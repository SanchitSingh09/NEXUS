from __future__ import annotations

import uuid
from collections import deque
from dataclasses import dataclass, field
from typing import Any

from app.agents.multi.allocators import Allocation, get_allocator
from app.agents.multi.blackboard import Blackboard
from app.agents.multi.constraints import (
    CandidateProfile,
    SubProblemSpec,
    TeamConstraints,
    check_hard_constraints_single,
    load_team_weights,
)
from app.config import get_settings
from app.retrieval.db_loader import get_pg_conn
from app.retrieval.fusion import aggregate_profiles, rrf_fuse
from app.retrieval.indexer import index_manager
from app.scoring.final_score import score_candidates


def topological_schedule(sub_problems: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[str], int, bool]:
    """Topologically sort sub-problems, compute earliest start/end weeks and critical path.

    Returns (scheduled_sub_problems, critical_path_ids, total_weeks, has_cycle).
    """
    by_id = {sp["id"]: dict(sp) for sp in sub_problems}
    indeg = {sp_id: 0 for sp_id in by_id}
    adj: dict[str, list[str]] = {sp_id: [] for sp_id in by_id}

    for sp_id, sp in by_id.items():
        for dep in sp.get("depends_on") or []:
            if dep in by_id and dep != sp_id:
                indeg[sp_id] += 1
                adj[dep].append(sp_id)

    q = deque([sp_id for sp_id, d in indeg.items() if d == 0])
    order: list[str] = []
    while q:
        curr = q.popleft()
        order.append(curr)
        for nxt in adj[curr]:
            indeg[nxt] -= 1
            if indeg[nxt] == 0:
                q.append(nxt)

    if len(order) != len(by_id):
        return sub_problems, [], 0, True

    pred: dict[str, str | None] = {sp_id: None for sp_id in by_id}
    for sp_id in order:
        sp = by_id[sp_id]
        deps = [d for d in (sp.get("depends_on") or []) if d in by_id]
        if deps:
            best_dep = max(deps, key=lambda d: int(by_id[d]["end_week"]))
            start_w = int(by_id[best_dep]["end_week"]) + 1
            pred[sp_id] = best_dep
        else:
            start_w = 1
        effort = max(1, int(sp.get("estimated_effort_weeks", 4)))
        sp["start_week"] = start_w
        sp["end_week"] = start_w + effort - 1

    if not order:
        return [], [], 0, False

    last_sp = max(order, key=lambda sid: int(by_id[sid]["end_week"]))
    total_weeks = int(by_id[last_sp]["end_week"])
    crit: list[str] = []
    cur: str | None = last_sp
    while cur is not None:
        crit.append(cur)
        cur = pred[cur]
    crit.reverse()
    return [by_id[sid] for sid in order], crit, total_weeks, False


class ProblemAnalystAgent:
    id = "analyst"
    role = "problem_analyst"
    goals = "Decompose problem into 2-5 valid acyclic sub-problems and compute earliest-start schedule."

    def run(self, bb: Blackboard, override_sub_problems: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
        prob = bb.problem
        raw_sps: list[dict[str, Any]] = []

        if override_sub_problems:
            raw_sps = [dict(sp) for sp in override_sub_problems]
        else:
            structured = prob.get("structured") or {}
            ai_sug = structured.get("ai_suggestion") if isinstance(structured, dict) else {}
            req_skills = (ai_sug.get("required_skills") if isinstance(ai_sug, dict) else None) or []
            if len(req_skills) >= 2:
                for i, sk in enumerate(req_skills[:4]):
                    raw_sps.append(
                        {
                            "id": str(uuid.uuid4()),
                            "label": f"{sk} Workstream",
                            "description": f"Address {sk} for {prob.get('title', '')}",
                            "required_skills": [sk],
                            "estimated_effort_weeks": 4,
                            "hours_per_week": 8,
                            "priority": i + 1,
                            "depends_on": [raw_sps[i - 1]["id"]] if i >= 2 else [],
                        }
                    )
            else:
                raw_sps = [
                    {
                        "id": str(uuid.uuid4()),
                        "label": "Core Research & Methodology",
                        "description": f"Research and technical design for {prob.get('title', '')}",
                        "required_skills": req_skills or [prob.get("domain_name") or "Research"],
                        "estimated_effort_weeks": 4,
                        "hours_per_week": 8,
                        "priority": 1,
                        "depends_on": [],
                    },
                    {
                        "id": str(uuid.uuid4()),
                        "label": "Field Pilot & Implementation",
                        "description": f"Field deployment and validation for {prob.get('title', '')}",
                        "required_skills": req_skills or ["Field Deployment"],
                        "estimated_effort_weeks": 4,
                        "hours_per_week": 8,
                        "priority": 2,
                        "depends_on": [],
                    },
                ]

        # Validate uniqueness, non-empty skills, and acyclicity
        labels = [sp.get("label", "") for sp in raw_sps]
        if len(set(labels)) != len(labels) or any(not sp.get("required_skills") for sp in raw_sps):
            scheduled: list[dict[str, Any]] = []
            crit: list[str] = []
            total_w, has_cycle = 0, True
        else:
            scheduled, crit, total_w, has_cycle = topological_schedule(raw_sps)

        if has_cycle or not scheduled:
            # Fallback to single whole-problem sub-problem
            fallback_sp = {
                "id": str(uuid.uuid4()),
                "label": prob.get("title", "Whole Problem")[:60],
                "description": prob.get("description", "")[:300],
                "required_skills": ["General Domain"],
                "estimated_effort_weeks": 4,
                "hours_per_week": 8,
                "priority": 1,
                "depends_on": [],
                "start_week": 1,
                "end_week": 4,
            }
            scheduled = [fallback_sp]
            crit = [fallback_sp["id"]]
            total_w = 4
            bb.risks.append(
                {
                    "severity": "warn",
                    "code": "decomposition_failed",
                    "message": "Sub-problem decomposition failed validation or had a cycle; fell back to whole problem.",
                    "affected_sub_problems": [fallback_sp["id"]],
                    "suggestion": "Edit sub-problems manually before re-running.",
                }
            )

        bb.schedule = {"weeks_total": total_w, "critical_path": crit}
        for sp in scheduled:
            bb.post_message(
                sender=self.id,
                receiver="broadcast",
                msg_type="TaskAnnouncement",
                payload={
                    "sub_problem_id": sp["id"],
                    "label": sp["label"],
                    "required_skills": sp["required_skills"],
                    "effort_weeks": int(sp.get("estimated_effort_weeks", 4)),
                    "hours_per_week": int(sp.get("hours_per_week", 8)),
                    "priority": int(sp.get("priority", 1)),
                    "start_week": int(sp.get("start_week", 1)),
                    "end_week": int(sp.get("end_week", 4)),
                    "constraints": bb.constraints,
                },
            )
        return scheduled


@dataclass
class TalentScoutAgent:
    sub_problem: dict[str, Any]
    id: str = ""
    role: str = "talent_scout"
    _ranked_pool: list[dict[str, Any]] = field(default_factory=list)
    _cursor: int = 0

    def __post_init__(self) -> None:
        if not self.id:
            self.id = f"scout_{self.sub_problem['id'][:8]}"

    def bid(
        self,
        bb: Blackboard,
        candidates_map: dict[str, CandidateProfile],
        cons: TeamConstraints,
    ) -> dict[str, Any] | None:
        sp = self.sub_problem
        sp_spec = SubProblemSpec(
            id=sp["id"],
            label=sp["label"],
            required_skills={s.lower() for s in sp.get("required_skills", [])},
            hours_per_week=int(sp.get("hours_per_week", 8)),
            start_week=int(sp.get("start_week", 1)),
            end_week=int(sp.get("end_week", 4)),
        )
        store = index_manager.stores.get("profiles")
        bm25 = index_manager.bm25.get("profiles")
        if store is None or bm25 is None:
            index_manager.load_all()
            store = index_manager.stores.get("profiles")
            bm25 = index_manager.bm25.get("profiles")
        if store is None or bm25 is None:
            bb.post_message(
                sender=self.id,
                receiver="coordinator",
                msg_type="NoBid",
                payload={"scout_id": self.id, "sub_problem_id": sp["id"], "reason": "no_candidates"},
            )
            return None

        q = f"{sp['label']}. {sp.get('description', '')} Skills: {', '.join(sp.get('required_skills', []))}"
        settings = get_settings()
        qv = index_manager.embedder.embed_query(q)
        vr = store.search(qv, k=40, flt={"exclude_closed": True})
        br = bm25.search(q, k=40, flt={"exclude_closed": True})
        agg = aggregate_profiles(
            rrf_fuse(
                [
                    [(h.chunk_id, h.score, h.metadata, []) for h in vr.hits],
                    [(h.chunk_id, h.score, h.metadata, h.matched_terms) for h in br],
                ],
                k=settings.RRF_K,
                is_semantic=[True, False],
            )
        )[:15]

        if not agg:
            bb.post_message(
                sender=self.id,
                receiver="coordinator",
                msg_type="NoBid",
                payload={"scout_id": self.id, "sub_problem_id": sp["id"], "reason": "no_candidates"},
            )
            return None

        # Fetch missing candidate metadata from DB
        missing_keys = [(a.profile_id, a.profile_type) for a in agg if a.profile_id not in candidates_map]
        if missing_keys:
            _load_candidates_into_map(missing_keys, candidates_map)

        score_inputs = []
        for a in agg:
            cp = candidates_map.get(a.profile_id)
            if not cp or check_hard_constraints_single(cp, sp_spec, cons):
                continue
            score_inputs.append(
                {
                    "profile_id": a.profile_id,
                    "profile_type": a.profile_type,
                    "rerank_score": a.score,
                    "semantic_score": max((ch.semantic_score or a.score) for ch in a.supporting_chunks) if a.supporting_chunks else a.score,
                    "availability": cp.availability,
                    "profile_skills": [{"name": sk, "level": 4} for sk in cp.skills],
                    "years": [2023],
                    "evidence_ids": [ch.chunk_id for ch in a.supporting_chunks[:3]],
                }
            )

        if not score_inputs:
            bb.post_message(
                sender=self.id,
                receiver="coordinator",
                msg_type="NoBid",
                payload={"scout_id": self.id, "sub_problem_id": sp["id"], "reason": "all_unavailable"},
            )
            return None

        scored = score_candidates(score_inputs, required_skills=sp.get("required_skills", []))
        self._ranked_pool = scored
        self._cursor = min(5, len(scored))
        top5 = scored[:5]

        req_set = sp_spec.required_skills
        union_sk = set().union(*(candidates_map[x["profile_id"]].skills for x in top5)) if top5 else set()
        cov_ratio = round(len(req_set & union_sk) / max(1, len(req_set)), 4)

        payload = {
            "scout_id": self.id,
            "sub_problem_id": sp["id"],
            "ranked_candidates": [
                {
                    "profile_id": x["profile_id"],
                    "profile_type": x["profile_type"],
                    "score": x["final_score"],
                    "components": x["score_breakdown"]["components"],
                    "proposed_hours": sp_spec.hours_per_week,
                    "evidence_ids": x.get("evidence_ids", []),
                }
                for x in top5
            ],
            "coverage_of_required_skills": cov_ratio,
            "confidence_note": f"Top {len(top5)} candidates scored for {sp['label']}",
        }
        bb.post_message(sender=self.id, receiver="coordinator", msg_type="Bid", payload=payload)
        return payload

    def counter_bid(self, bb: Blackboard, sp_id: str) -> list[dict[str, Any]]:
        nxt = self._ranked_pool[self._cursor : self._cursor + 3]
        self._cursor += len(nxt)
        if not nxt:
            return []
        existing = list(bb.candidate_pools.get(sp_id, []))
        for x in nxt:
            existing.append(
                {
                    "profile_id": x["profile_id"],
                    "profile_type": x["profile_type"],
                    "score": x["final_score"],
                    "components": x["score_breakdown"]["components"],
                    "proposed_hours": int(self.sub_problem.get("hours_per_week", 8)),
                    "evidence_ids": x.get("evidence_ids", []),
                }
            )
        bb.candidate_pools[sp_id] = existing
        return existing


class CoordinatorAgent:
    id = "coordinator"
    role = "coordinator"

    def allocate_and_negotiate(
        self,
        bb: Blackboard,
        scouts: dict[str, TalentScoutAgent],
        candidates_map: dict[str, CandidateProfile],
        cons: TeamConstraints,
        *,
        strategy: str = "greedy_repair",
        max_rounds: int = 3,
        allow_relaxations: list[str] | None = None,
    ) -> tuple[Allocation, int, list[str]]:
        _, weights = load_team_weights(get_settings().TEAM_SCORING_CONFIG_PATH)
        sp_specs = {
            sp["id"]: SubProblemSpec(
                id=sp["id"],
                label=sp["label"],
                required_skills={s.lower() for s in sp.get("required_skills", [])},
                hours_per_week=int(sp.get("hours_per_week", 8)),
                start_week=int(sp.get("start_week", 1)),
                end_week=int(sp.get("end_week", 4)),
                priority=int(sp.get("priority", 1)),
                depends_on=list(sp.get("depends_on") or []),
            )
            for sp in bb.sub_problems
        }
        allocator = get_allocator(strategy)
        relaxations_applied: list[str] = []
        visited_pairs: set[tuple[str, str]] = set()
        best_alloc = Allocation({}, 0.0, [], 0.0, strategy)

        for r in range(1, max_rounds + 1):
            bb.round = r
            score_matrix: dict[tuple[str, str], float] = {}
            for sp_id, pool in bb.candidate_pools.items():
                for item in pool:
                    pid = item["profile_id"]
                    if (sp_id, pid) not in visited_pairs:
                        score_matrix[(pid, sp_id)] = float(item["score"])

            alloc = allocator.allocate(score_matrix, sp_specs, candidates_map, cons, weights)
            if alloc.objective >= best_alloc.objective or not best_alloc.assignments:
                best_alloc = alloc

            unfilled = [sp_id for sp_id in sp_specs if sp_id not in best_alloc.assignments]
            if not unfilled:
                break

            # Send Conflict + Counter to scouts for unfilled sub-problems
            progressed = False
            for sp_id in unfilled:
                bb.post_message(
                    sender=self.id,
                    receiver=scouts[sp_id].id if sp_id in scouts else "broadcast",
                    msg_type="Conflict",
                    payload={"profile_id": "none", "sub_problem_ids": [sp_id], "reason": "unfilled", "details": "Sub-problem unfilled; requesting next-best candidates"},
                )
                if sp_id in scouts:
                    bb.post_message(
                        sender=self.id,
                        receiver=scouts[sp_id].id,
                        msg_type="Counter",
                        payload={"sub_problem_id": sp_id, "request": "next_best", "params": {}},
                    )
                    added = scouts[sp_id].counter_bid(bb, sp_id)
                    if added:
                        progressed = True

            # Apply one relaxation if configured and still unfilled
            if not progressed and allow_relaxations:
                for rel in allow_relaxations:
                    if rel in relaxations_applied:
                        continue
                    if rel == "extend_deadline":
                        cons.deadline_week += 2
                        relaxations_applied.append("extend_deadline:+2w")
                        progressed = True
                        break
                    if rel == "reduce_hours":
                        for sp in sp_specs.values():
                            sp.hours_per_week = max(2, sp.hours_per_week - 2)
                        relaxations_applied.append("reduce_hours:-2h/w")
                        progressed = True
                        break
            if not progressed:
                break

        for sp_id, pid in best_alloc.assignments.items():
            sp = sp_specs[sp_id]
            cp = candidates_map[pid]
            bb.post_message(
                sender=self.id,
                receiver="broadcast",
                msg_type="Assignment",
                payload={
                    "sub_problem_id": sp_id,
                    "profile_id": pid,
                    "profile_type": cp.profile_type,
                    "hours_per_week": sp.hours_per_week,
                    "start_week": sp.start_week,
                    "end_week": sp.end_week,
                    "score": best_alloc.objective,
                },
            )
        return best_alloc, bb.round, relaxations_applied


class ReviewerAgent:
    id = "reviewer"
    role = "reviewer"

    def review(
        self,
        bb: Blackboard,
        alloc: Allocation,
        candidates_map: dict[str, CandidateProfile],
    ) -> list[dict[str, Any]]:
        risks: list[dict[str, Any]] = list(bb.risks)
        sp_by_id = {sp["id"]: sp for sp in bb.sub_problems}

        unfilled = [sp_id for sp_id in sp_by_id if sp_id not in alloc.assignments]
        if unfilled:
            risks.append(
                {
                    "severity": "high",
                    "code": "unfilled_sub_problems",
                    "message": f"{len(unfilled)} sub-problem(s) could not be filled under current constraints.",
                    "affected_sub_problems": unfilled,
                    "suggestion": "Broaden filters, allow constraint relaxations, or add candidates manually.",
                }
            )

        # Single point of failure (>40% of total hours)
        hours_by_pid: dict[str, int] = {}
        total_h = 0
        types_seen: set[str] = set()
        for sp_id, pid in alloc.assignments.items():
            h = int(sp_by_id[sp_id].get("hours_per_week", 8))
            hours_by_pid[pid] = hours_by_pid.get(pid, 0) + h
            total_h += h
            if pid in candidates_map:
                types_seen.add(candidates_map[pid].profile_type)

        if total_h > 0 and len(alloc.assignments) >= 2:
            for pid, h in hours_by_pid.items():
                if (h / total_h) > 0.40:
                    risks.append(
                        {
                            "severity": "warn",
                            "code": "single_point_of_failure",
                            "message": f"Profile {pid[:8]} carries {round(100 * h / total_h)}% of team hours.",
                            "affected_sub_problems": [sp_id for sp_id, p in alloc.assignments.items() if p == pid],
                            "suggestion": "Consider swapping one sub-problem to spread load.",
                        }
                    )

        if len(alloc.assignments) >= 2 and len(types_seen) == 1:
            risks.append(
                {
                    "severity": "info",
                    "code": "single_sector_team",
                    "message": f"All assigned members are {next(iter(types_seen))}s.",
                    "affected_sub_problems": list(alloc.assignments.keys()),
                    "suggestion": "Consider adding an industry expert or academic researcher for cross-sector balance.",
                }
            )
        return risks


def _load_candidates_into_map(keys: list[tuple[str, str]], candidates_map: dict[str, CandidateProfile]) -> None:
    r_ids = [pid for pid, pt in keys if pt == "researcher"]
    e_ids = [pid for pid, pt in keys if pt == "expert"]
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            if r_ids:
                cur.execute(
                    """
                    SELECT rp.id, rp."userId", rp.discoverable, rp.availability::text, rp."weeklyHoursCapacity",
                           rp.languages, u."deletedAt",
                           COALESCE(pc."weeklyHoursCommitted", 0) AS committed,
                           COALESCE(pc."maxConcurrentAssignments", 2) AS max_conc
                    FROM researcher_profiles rp
                    JOIN users u ON u.id = rp."userId"
                    LEFT JOIN profile_capacity pc ON pc."profileId" = rp.id AND pc."profileType" = 'researcher'
                    WHERE rp.id = ANY(%s)
                    """,
                    (r_ids,),
                )
                for r in cur.fetchall():
                    tot = int(r["weeklyHoursCapacity"] or 16)
                    rem = max(0, tot - int(r["committed"] or 0))
                    candidates_map[r["id"]] = CandidateProfile(
                        profile_id=r["id"],
                        profile_type="researcher",
                        user_id=r["userId"],
                        discoverable=bool(r["discoverable"]),
                        deleted=r["deletedAt"] is not None,
                        availability=r["availability"],
                        weekly_hours_remaining=rem,
                        max_concurrent_assignments=int(r["max_conc"] or 2),
                        languages={str(x).lower() for x in (r["languages"] or [])},
                    )
            if e_ids:
                cur.execute(
                    """
                    SELECT ep.id, ep."userId", ep.discoverable, ep.availability::text, ep."weeklyHoursCapacity",
                           ep.languages, u."deletedAt",
                           COALESCE(pc."weeklyHoursCommitted", 0) AS committed,
                           COALESCE(pc."maxConcurrentAssignments", 2) AS max_conc
                    FROM expert_profiles ep
                    JOIN users u ON u.id = ep."userId"
                    LEFT JOIN profile_capacity pc ON pc."profileId" = ep.id AND pc."profileType" = 'expert'
                    WHERE ep.id = ANY(%s)
                    """,
                    (e_ids,),
                )
                for r in cur.fetchall():
                    tot = int(r["weeklyHoursCapacity"] or 16)
                    rem = max(0, tot - int(r["committed"] or 0))
                    candidates_map[r["id"]] = CandidateProfile(
                        profile_id=r["id"],
                        profile_type="expert",
                        user_id=r["userId"],
                        discoverable=bool(r["discoverable"]),
                        deleted=r["deletedAt"] is not None,
                        availability=r["availability"],
                        weekly_hours_remaining=rem,
                        max_concurrent_assignments=int(r["max_conc"] or 2),
                        languages={str(x).lower() for x in (r["languages"] or [])},
                    )

            all_ids = [pid for pid, _ in keys if pid in candidates_map]
            if all_ids:
                cur.execute(
                    """
                    SELECT ps."profileId", LOWER(sk.name) AS skill_name
                    FROM profile_skills ps JOIN skills sk ON sk.id = ps."skillId"
                    WHERE ps."profileId" = ANY(%s)
                    """,
                    (all_ids,),
                )
                for sr in cur.fetchall():
                    candidates_map[sr["profileId"]].skills.add(sr["skill_name"])
