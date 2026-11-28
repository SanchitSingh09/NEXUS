from __future__ import annotations

import asyncio
import json
import time
import uuid
from typing import Any

from app.agents.multi.blackboard import Blackboard
from app.agents.multi.constraints import CandidateProfile, TeamConstraints
from app.agents.multi.proposal import TeamProposalModel, build_proposal
from app.agents.multi.roles import CoordinatorAgent, ProblemAnalystAgent, ReviewerAgent, TalentScoutAgent
from app.config import get_settings
from app.core.logging import get_logger
from app.rag.pipeline import _fetch_problem_row
from app.retrieval.db_loader import get_pg_conn

logger = get_logger("agents.multi.supervisor")


class TeamRunSupervisor:
    def __init__(self) -> None:
        self._runs: dict[str, dict[str, Any]] = {}
        self._queues: dict[str, list[asyncio.Queue[dict[str, Any]]]] = {}
        self._cancelled: set[str] = set()

    def _emit(self, run_id: str, event: str, data: dict[str, Any]) -> None:
        ev = {"event": event, "data": data}
        for q in self._queues.get(run_id, []):
            q.put_nowait(ev)

    def subscribe(self, run_id: str) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
        self._queues.setdefault(run_id, []).append(q)
        return q

    def unsubscribe(self, run_id: str, q: asyncio.Queue[dict[str, Any]]) -> None:
        qs = self._queues.get(run_id, [])
        if q in qs:
            qs.remove(q)

    def cancel(self, run_id: str) -> None:
        self._cancelled.add(run_id)

    def get_status(self, run_id: str) -> dict[str, Any] | None:
        if run_id in self._runs:
            return self._runs[run_id]
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute('SELECT id, "problemId", status::text, stats, error FROM team_runs WHERE id = %s', (run_id,))
                row = cur.fetchone()
                if not row:
                    return None
                return {"run_id": row["id"], "problem_id": row["problemId"], "status": row["status"], "stats": row["stats"] or {}, "error": row["error"]}

    def start_run(
        self,
        *,
        problem_id: str,
        requested_by: str,
        constraints: dict[str, Any] | None = None,
        strategy: str | None = None,
        override_sub_problems: list[dict[str, Any]] | None = None,
        idempotency_key: str | None = None,
    ) -> str:
        if idempotency_key:
            with get_pg_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        'SELECT id FROM team_runs WHERE "problemId" = %s AND "idempotencyKey" = %s',
                        (problem_id, idempotency_key),
                    )
                    ex = cur.fetchone()
                    if ex:
                        return str(ex["id"])

        run_id = str(uuid.uuid4())
        settings = get_settings()
        params = {
            "constraints": constraints or {},
            "strategy": strategy or settings.TEAM_ALLOCATOR,
            "max_rounds": settings.TEAM_MAX_ROUNDS,
            "pipeline_version": settings.TEAM_PIPELINE_VERSION,
        }
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO team_runs (id, "problemId", "requestedBy", status, "idempotencyKey", params, "startedAt")
                    VALUES (%s, %s, %s, 'queued'::"TeamRunStatus", %s, %s::jsonb, NOW())
                    """,
                    (run_id, problem_id, requested_by, idempotency_key, json.dumps(params)),
                )
            conn.commit()

        self._runs[run_id] = {"run_id": run_id, "problem_id": problem_id, "status": "queued", "stats": {}, "proposal": None}
        asyncio.create_task(self._execute(run_id, problem_id, constraints or {}, str(params["strategy"]), override_sub_problems))
        return run_id

    async def _execute(
        self,
        run_id: str,
        problem_id: str,
        constraints_dict: dict[str, Any],
        strategy: str,
        override_sub_problems: list[dict[str, Any]] | None,
    ) -> None:
        settings = get_settings()
        t0 = time.perf_counter()
        state = self._runs[run_id]
        state["status"] = "running"
        partial_flag = False

        try:
            with get_pg_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute('UPDATE team_runs SET status = \'running\'::"TeamRunStatus" WHERE id = %s', (run_id,))
                conn.commit()

            prob = _fetch_problem_row(problem_id)
            if not prob:
                raise ValueError("Problem not found")

            bb = Blackboard(team_run_id=run_id, problem=prob, constraints=constraints_dict, max_messages=settings.TEAM_MAX_MESSAGES)
            cons = TeamConstraints(
                problem_submitter_id=str(prob.get("submitterId", "")),
                excluded_profile_ids=set(constraints_dict.get("excluded_profile_ids") or []),
                required_languages={str(x).lower() for x in (constraints_dict.get("required_languages") or [])},
                max_team_size=int(constraints_dict.get("max_team_size", 6)),
                max_total_hours_per_week=int(constraints_dict.get("max_total_hours_per_week", 60)),
                deadline_week=int(constraints_dict.get("deadline_week", 52)),
                locked_assignments=dict(constraints_dict.get("locked_assignments") or {}),
            )

            # 1. Analyst
            self._emit(run_id, "stage", {"stage": "analyst", "message": "Problem Analyst decomposing challenge"})
            analyst = ProblemAnalystAgent()
            scheduled_sps = analyst.run(bb, override_sub_problems)

            # 2. Scouts concurrently with failure isolation
            self._emit(run_id, "stage", {"stage": "scouts", "message": f"Running {len(scheduled_sps)} Talent Scouts"})
            scouts = {sp["id"]: TalentScoutAgent(sub_problem=sp) for sp in scheduled_sps}
            candidates_map: dict[str, CandidateProfile] = {}

            async def _run_scout(sc: TalentScoutAgent) -> None:
                nonlocal partial_flag
                try:
                    await asyncio.to_thread(sc.bid, bb, candidates_map, cons)
                except Exception as exc:
                    partial_flag = True
                    bb.post_message(
                        sender=sc.id,
                        receiver="coordinator",
                        msg_type="Error",
                        payload={"code": "SCOUT_ERROR", "message": str(exc)[:160]},
                    )
                    bb.post_message(
                        sender=sc.id,
                        receiver="coordinator",
                        msg_type="NoBid",
                        payload={"scout_id": sc.id, "sub_problem_id": sc.sub_problem["id"], "reason": "scout_error"},
                    )

            await asyncio.gather(*(_run_scout(sc) for sc in scouts.values()))

            # 3. Coordinator + Negotiation
            self._emit(run_id, "stage", {"stage": "coordinator", "message": "Coordinator allocating and resolving conflicts"})
            coord = CoordinatorAgent()
            alloc, rounds_used, relaxations = coord.allocate_and_negotiate(
                bb,
                scouts,
                candidates_map,
                cons,
                strategy=strategy,
                max_rounds=settings.TEAM_MAX_ROUNDS,
                allow_relaxations=list(constraints_dict.get("allowed_relaxations") or []),
            )

            # 4. Reviewer
            self._emit(run_id, "stage", {"stage": "reviewer", "message": "Reviewer checking coverage and risks"})
            reviewer = ReviewerAgent()
            risks = reviewer.review(bb, alloc, candidates_map)

            # 5. Build & persist Proposal + Messages + AllocationCandidates
            proposal: TeamProposalModel = build_proposal(
                bb,
                alloc,
                candidates_map,
                risks,
                negotiation_rounds=rounds_used,
                relaxations_applied=relaxations,
            )
            prop_id = self._persist_results(run_id, problem_id, bb, proposal)
            stats = {
                "messages_count": len(bb.messages),
                "rounds": rounds_used,
                "conflicts": len(bb.conflicts),
                "total_ms": round((time.perf_counter() - t0) * 1000, 2),
                "allocator_ms": alloc.runtime_ms,
            }
            final_status = "partial" if (partial_flag or any(not sp["assigned"] for sp in proposal.sub_problems)) else "done"
            state["status"] = final_status
            state["stats"] = stats
            state["proposal"] = {"id": prop_id, **proposal.model_dump()}

            with get_pg_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        'UPDATE team_runs SET status = %s::"TeamRunStatus", "finishedAt" = NOW(), stats = %s::jsonb WHERE id = %s',
                        (final_status, json.dumps(stats), run_id),
                    )
                conn.commit()

            self._emit(run_id, "proposal_ready", state["proposal"])
            self._emit(run_id, "done", {"status": final_status, "stats": stats})
        except Exception as exc:
            logger.error("team_run_failed", run_id=run_id, error=str(exc))
            state["status"] = "failed"
            with get_pg_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        'UPDATE team_runs SET status = \'failed\'::"TeamRunStatus", "finishedAt" = NOW(), error = %s WHERE id = %s',
                        (str(exc)[:400], run_id),
                    )
                conn.commit()
            self._emit(run_id, "error", {"error": str(exc)[:200]})

    def _persist_results(self, run_id: str, problem_id: str, bb: Blackboard, prop: TeamProposalModel) -> str:
        prop_id = str(uuid.uuid4())
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute('SELECT COALESCE(MAX(version), 0) AS mv FROM team_proposals WHERE "problemId" = %s', (problem_id,))
                next_ver = int((cur.fetchone() or {}).get("mv", 0)) + 1
                cur.execute(
                    'UPDATE team_proposals SET status = \'superseded\'::"TeamProposalStatus" WHERE "problemId" = %s AND status = \'proposed\'',
                    (problem_id,),
                )
                cur.execute(
                    """
                    INSERT INTO team_proposals (
                        id, "teamRunId", "problemId", version, status, "totalScore",
                        coverage, risks, timeline, members, "subProblems", load, summary,
                        "allocatorUsed", "negotiationRounds", "relaxationsApplied", "weightsVersion", "pipelineVersion", "createdAt"
                    )
                    VALUES (
                        %s, %s, %s, %s, 'proposed'::"TeamProposalStatus", %s,
                        %s::jsonb, %s::jsonb, %s::jsonb, %s::jsonb, %s::jsonb, %s::jsonb, %s,
                        %s, %s, %s, %s, %s, NOW()
                    )
                    """,
                    (
                        prop_id,
                        run_id,
                        problem_id,
                        next_ver,
                        prop.total_score,
                        json.dumps(prop.coverage),
                        json.dumps(prop.risks),
                        json.dumps(prop.timeline),
                        json.dumps(prop.members),
                        json.dumps(prop.sub_problems),
                        json.dumps(prop.load),
                        prop.summary,
                        prop.allocator_used,
                        prop.negotiation_rounds,
                        prop.relaxations_applied,
                        prop.weights_version,
                        prop.pipeline_version,
                    ),
                )

                for msg in bb.messages:
                    cur.execute(
                        """
                        INSERT INTO ma_messages (id, "teamRunId", seq, sender, receiver, type, round, payload, "createdAt")
                        VALUES (%s, %s, %s, %s, %s, %s::"MaMessageType", %s, %s::jsonb, NOW())
                        """,
                        (str(uuid.uuid4()), run_id, msg.seq, msg.sender, msg.receiver, msg.type, msg.round, json.dumps(msg.payload)),
                    )

                assigned_pairs = {(sp["id"], sp["lead_profile_id"]) for sp in prop.sub_problems if sp["assigned"]}
                for sp_id, pool in bb.candidate_pools.items():
                    for rank_idx, item in enumerate(pool, start=1):
                        cur.execute(
                            """
                            INSERT INTO allocation_candidates (
                                id, "teamRunId", "subProblemId", "profileId", "profileType",
                                score, components, "costHours", selected, rank
                            )
                            VALUES (%s, %s, %s, %s, %s::"ProfileType", %s, %s::jsonb, %s, %s, %s)
                            """,
                            (
                                str(uuid.uuid4()),
                                run_id,
                                sp_id,
                                item["profile_id"],
                                item["profile_type"],
                                float(item["score"]),
                                json.dumps(item.get("components", {})),
                                int(item.get("proposed_hours", 8)),
                                (sp_id, item["profile_id"]) in assigned_pairs,
                                rank_idx,
                            ),
                        )
            conn.commit()
        return prop_id


team_supervisor = TeamRunSupervisor()
