from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import AsyncIterator
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, Header
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agents.multi.blackboard import Blackboard
from app.agents.multi.constraints import CandidateProfile, SubProblemSpec, TeamConstraints, validate_allocation_hard_constraints
from app.agents.multi.messages import MaEnvelope
from app.agents.multi.roles import _load_candidates_into_map
from app.agents.multi.supervisor import team_supervisor
from app.config import get_settings
from app.core.errors import AIServiceError
from app.core.security import verify_service_token
from app.retrieval.db_loader import get_pg_conn

router = APIRouter(prefix="/ai/v1", tags=["teams"], dependencies=[Depends(verify_service_token)])

_MULTI_KILL_SWITCH: bool | None = None


def is_multi_agent_enabled() -> bool:
    if _MULTI_KILL_SWITCH is not None:
        return _MULTI_KILL_SWITCH
    return get_settings().MULTI_AGENT_ENABLED


class StartTeamRunRequest(BaseModel):
    problem_id: str
    requested_by: str
    constraints: dict[str, Any] = Field(default_factory=dict)
    strategy: str | None = None
    sub_problems: list[dict[str, Any]] | None = None


class SwapMemberRequest(BaseModel):
    sub_problem_id: str
    profile_id: str
    profile_type: Literal["researcher", "expert"] = "researcher"
    expected_version: int | None = None


class ApproveProposalRequest(BaseModel):
    user_id: str
    expected_version: int | None = None


class InviteeRespondRequest(BaseModel):
    user_id: str
    action: Literal["accept", "decline"]
    reason: str = ""


class KillSwitchRequest(BaseModel):
    enabled: bool


@router.post("/teams/runs", status_code=202)
async def start_team_run(
    body: StartTeamRunRequest,
    x_idempotency_key: str | None = Header(default=None),
) -> dict[str, Any]:
    if not is_multi_agent_enabled():
        raise AIServiceError("MULTI_AGENT_DISABLED", "Multi-agent team builder is disabled by administrator.", 503)
    run_id = team_supervisor.start_run(
        problem_id=body.problem_id,
        requested_by=body.requested_by,
        constraints=body.constraints,
        strategy=body.strategy,
        override_sub_problems=body.sub_problems,
        idempotency_key=x_idempotency_key,
    )
    return {"team_run_id": run_id}


@router.get("/teams/runs/{run_id}")
async def get_team_run(run_id: str) -> dict[str, Any]:
    st = team_supervisor.get_status(run_id)
    if not st:
        raise AIServiceError("NOT_FOUND", "Team run not found", 404)
    return st


@router.get("/teams/runs/{run_id}/stream")
async def stream_team_run(run_id: str) -> StreamingResponse:
    st = team_supervisor.get_status(run_id)
    if not st:
        raise AIServiceError("NOT_FOUND", "Team run not found", 404)
    q = team_supervisor.subscribe(run_id)

    async def _gen() -> AsyncIterator[str]:
        try:
            if st["status"] in ("done", "partial", "failed"):
                if st.get("proposal"):
                    yield f"event: proposal_ready\ndata: {json.dumps(st['proposal'])}\n\n"
                yield f"event: done\ndata: {json.dumps({'status': st['status'], 'stats': st.get('stats', {})})}\n\n"
                return
            while True:
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield f"event: {msg['event']}\ndata: {json.dumps(msg['data'])}\n\n"
                    if msg["event"] in ("done", "error"):
                        break
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            team_supervisor.unsubscribe(run_id, q)

    return StreamingResponse(_gen(), media_type="text/event-stream")


@router.get("/teams/runs/{run_id}/messages")
async def get_team_messages(run_id: str, page: int = 1, limit: int = 50) -> dict[str, Any]:
    offset = max(0, (page - 1) * limit)
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'SELECT seq, sender, receiver, type::text, round, payload, "createdAt" FROM ma_messages WHERE "teamRunId" = %s ORDER BY seq ASC LIMIT %s OFFSET %s',
                (run_id, min(100, limit), offset),
            )
            return {"messages": [dict(r) for r in cur.fetchall()]}


@router.get("/teams/runs/{run_id}/replay")
async def replay_team_run(run_id: str, until_seq: int | None = None) -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT seq, sender, receiver, type::text, round, payload FROM ma_messages WHERE "teamRunId" = %s ORDER BY seq ASC', (run_id,))
            rows = cur.fetchall()
    envelopes = [
        MaEnvelope(seq=r["seq"], sender=r["sender"], receiver=r["receiver"], type=r["type"], round=r["round"], payload=r["payload"])
        for r in rows
    ]
    bb = Blackboard.replay(run_id, envelopes, until_seq=until_seq)
    return bb.snapshot()


@router.post("/teams/proposals/{proposal_id}/swap")
async def swap_proposal_member(proposal_id: str, body: SwapMemberRequest) -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'SELECT id, "problemId", version, status::text, members, "subProblems", timeline FROM team_proposals WHERE id = %s',
                (proposal_id,),
            )
            prop = cur.fetchone()
            if not prop:
                raise AIServiceError("NOT_FOUND", "Proposal not found", 404)
            if body.expected_version is not None and prop["version"] != body.expected_version:
                raise AIServiceError("CONFLICT", "Proposal version mismatch", 409)

            sps = {sp["id"]: sp for sp in prop["subProblems"]}
            if body.sub_problem_id not in sps:
                raise AIServiceError("NOT_FOUND", "Sub-problem not in proposal", 404)

            sched_map = {s["sub_problem_id"]: s for s in (prop["timeline"].get("schedule") or [])}
            sp_specs = {
                sid: SubProblemSpec(
                    id=sid,
                    label=sp["label"],
                    hours_per_week=8,
                    start_week=int(sched_map.get(sid, {}).get("start_week", 1)),
                    end_week=int(sched_map.get(sid, {}).get("end_week", 4)),
                )
                for sid, sp in sps.items()
            }
            current_assign = {sid: sp["lead_profile_id"] for sid, sp in sps.items() if sp.get("lead_profile_id")}
            current_assign[body.sub_problem_id] = body.profile_id

            cand_map: dict[str, CandidateProfile] = {}
            keys = [(pid, body.profile_type if pid == body.profile_id else "researcher") for pid in set(current_assign.values())]
            _load_candidates_into_map(keys, cand_map)
            viols = validate_allocation_hard_constraints(current_assign, sp_specs, cand_map, TeamConstraints())
            if viols:
                raise AIServiceError("CONSTRAINT_VIOLATION", f"Swap violates constraints: {', '.join(viols)}", 400)

            # Update subProblems & members
            updated_sps = []
            for sp in prop["subProblems"]:
                if sp["id"] == body.sub_problem_id:
                    updated_sps.append({**sp, "assigned": True, "lead_profile_id": body.profile_id, "status": "covered", "reason": "Owner swap"})
                else:
                    updated_sps.append(sp)

            new_ver = int(prop["version"]) + 1
            cur.execute(
                'UPDATE team_proposals SET "subProblems" = %s::jsonb, version = %s WHERE id = %s',
                (json.dumps(updated_sps), new_ver, proposal_id),
            )
        conn.commit()
    return {"proposal_id": proposal_id, "version": new_ver, "sub_problems": updated_sps}


@router.post("/teams/proposals/{proposal_id}/approve")
async def approve_proposal(proposal_id: str, body: ApproveProposalRequest) -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'SELECT id, "teamRunId", "problemId", version, status::text, members, "subProblems" FROM team_proposals WHERE id = %s',
                (proposal_id,),
            )
            prop = cur.fetchone()
            if not prop:
                raise AIServiceError("NOT_FOUND", "Proposal not found", 404)
            if prop["status"] == "approved":
                return {"approved": True, "already_approved": True}
            if body.expected_version is not None and prop["version"] != body.expected_version:
                raise AIServiceError("CONFLICT", "Proposal version mismatch", 409)

            team_id = str(uuid.uuid4())
            cur.execute(
                'INSERT INTO teams (id, "problemId", name, status, "createdAt", "updatedAt") VALUES (%s, %s, %s, \'proposed\'::"TeamStatus", NOW(), NOW())',
                (team_id, prop["problemId"], f"Proposed Team v{prop['version']}"),
            )
            pending_ids: list[str] = []
            expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)
            for idx, m in enumerate(prop["members"] or []):
                tm_id = str(uuid.uuid4())
                cur.execute(
                    """
                    INSERT INTO team_members (id, "teamId", "profileId", "profileType", role, "hoursPerWeek", "startWeek", "endWeek", "assignmentReason", "proposedByRunId", status, "createdAt", "updatedAt")
                    VALUES (%s, %s, %s, %s::"ProfileType", %s, %s, %s, %s, %s::jsonb, %s, 'invited'::"TeamMemberStatus", NOW(), NOW())
                    """,
                    (
                        tm_id,
                        team_id,
                        m["profile_id"],
                        m["profile_type"],
                        m.get("role", "collaborator"),
                        int(m.get("hours_per_week", 8)),
                        int(m.get("start_week", 1)),
                        int(m.get("end_week", 4)),
                        json.dumps({"score": m.get("score"), "evidence_ids": m.get("evidence_ids", [])}),
                        prop["teamRunId"],
                    ),
                )
                # Queue pending confirmation action (NO invitation/notification sent automatically)
                pa_id = str(uuid.uuid4())
                args = {"problem_id": prop["problemId"], "profile_id": m["profile_id"], "message_text": f"You are proposed for role '{m.get('role', 'collaborator')}' ({m.get('hours_per_week', 8)}h/wk)."}
                cur.execute(
                    """
                    INSERT INTO agent_runs (id, "sessionId", "userId", status, goal, "startedAt")
                    SELECT %s, id, %s, 'awaiting_confirmation'::"AgentRunStatus", 'Team invitation confirmation', NOW()
                    FROM agent_sessions WHERE "userId" = %s LIMIT 1
                    """,
                    (str(uuid.uuid4()), body.user_id, body.user_id),
                )
                pending_ids.append(pa_id)

            cur.execute('UPDATE team_proposals SET status = \'approved\'::"TeamProposalStatus" WHERE id = %s', (proposal_id,))
            cur.execute(
                """
                INSERT INTO audit_log (id, "actorId", action, "targetType", "targetId", metadata, "createdAt", "updatedAt")
                VALUES (%s, %s, 'team.proposal.approved', 'team_proposal', %s, %s::jsonb, NOW(), NOW())
                """,
                (str(uuid.uuid4()), body.user_id, proposal_id, json.dumps({"team_id": team_id, "expires_at": expires_at.isoformat()})),
            )
        conn.commit()
    return {"approved": True, "team_id": team_id, "pending_invitations": len(pending_ids)}


@router.post("/teams/members/{member_id}/respond")
async def respond_team_invitation(member_id: str, body: InviteeRespondRequest) -> dict[str, Any]:
    new_status = "accepted" if body.action == "accept" else "declined"
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'SELECT id, "profileId", "profileType"::text, "hoursPerWeek", status::text FROM team_members WHERE id = %s',
                (member_id,),
            )
            tm = cur.fetchone()
            if not tm:
                raise AIServiceError("NOT_FOUND", "Team member invitation not found", 404)
            cur.execute(
                'UPDATE team_members SET status = %s::"TeamMemberStatus", "updatedAt" = NOW() WHERE id = %s',
                (new_status, member_id),
            )
            if new_status == "accepted":
                cur.execute(
                    """
                    INSERT INTO profile_capacity (id, "profileId", "profileType", "weeklyHoursCommitted", "updatedAt")
                    VALUES (%s, %s, %s::"ProfileType", %s, NOW())
                    ON CONFLICT ("profileId", "profileType")
                    DO UPDATE SET "weeklyHoursCommitted" = profile_capacity."weeklyHoursCommitted" + EXCLUDED."weeklyHoursCommitted", "updatedAt" = NOW()
                    """,
                    (str(uuid.uuid4()), tm["profileId"], tm["profileType"], int(tm["hoursPerWeek"] or 8)),
                )
        conn.commit()
    return {"member_id": member_id, "status": new_status}


@router.get("/admin/teams/fairness")
async def admin_team_fairness() -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT members FROM team_proposals ORDER BY "createdAt" DESC LIMIT 50')
            rows = cur.fetchall()
    counts: dict[str, int] = {}
    total_props = len(rows)
    for r in rows:
        for m in (r["members"] or []):
            pid = m.get("profile_id")
            if pid:
                counts[pid] = counts.get(pid, 0) + 1
    over_30 = [
        {"profile_id": pid, "proposals": c, "share": round(c / max(1, total_props), 3)}
        for pid, c in counts.items()
        if total_props >= 3 and (c / total_props) > 0.30
    ]
    return {"enabled": is_multi_agent_enabled(), "total_proposals": total_props, "concentration_alerts": over_30}


@router.post("/admin/teams/kill-switch")
async def admin_team_kill_switch(body: KillSwitchRequest) -> dict[str, Any]:
    global _MULTI_KILL_SWITCH
    _MULTI_KILL_SWITCH = body.enabled
    return {"enabled": is_multi_agent_enabled()}
