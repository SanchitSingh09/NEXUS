from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Depends, Header
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agents.langchain_agent import LangChainReActAgent
from app.agents.react_agent import (
    AgentRunConfig,
    CustomReActAgent,
    confirm_pending_action,
    reject_pending_action,
)
from app.config import get_settings
from app.core.errors import AIServiceError
from app.core.logging import get_logger
from app.core.security import verify_service_token
from app.llm.factory import get_llm_client
from app.retrieval.db_loader import get_pg_conn
from app.retrieval.indexer import index_manager

logger = get_logger("api.agent")
router = APIRouter(prefix="/ai/v1", tags=["agent"], dependencies=[Depends(verify_service_token)])

_RUNTIME_KILL_SWITCH: bool | None = None
_RUN_EVENTS: dict[str, list[dict[str, Any]]] = {}
_RUN_SUBSCRIBERS: dict[str, list[asyncio.Queue[dict[str, Any]]]] = {}
_ACTIVE_AGENTS: dict[str, Any] = {}


def is_agent_enabled() -> bool:
    if _RUNTIME_KILL_SWITCH is not None:
        return _RUNTIME_KILL_SWITCH
    return get_settings().AGENT_ENABLED


class CreateSessionRequest(BaseModel):
    user_id: str
    problem_id: str | None = None
    title: str = "New Match Assistant Session"


class SendMessageRequest(BaseModel):
    user_id: str
    role: str = "citizen"
    content: str = Field(min_length=1, max_length=2000)
    impl: str | None = None


class ConfirmActionRequest(BaseModel):
    user_id: str
    role: str = "citizen"
    edits: dict[str, Any] | None = None


class RejectActionRequest(BaseModel):
    user_id: str


class KillSwitchRequest(BaseModel):
    enabled: bool


@router.post("/agent/sessions")
async def create_session(body: CreateSessionRequest) -> dict[str, Any]:
    sid = str(uuid.uuid4())
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO agent_sessions (id, "userId", "problemId", title, status, "createdAt", "lastActiveAt")
                VALUES (%s, %s, %s, %s, 'active'::"AgentSessionStatus", NOW(), NOW())
                """,
                (sid, body.user_id, body.problem_id, body.title[:120]),
            )
        conn.commit()
    return {"session_id": sid}


@router.get("/agent/sessions")
async def list_sessions(user_id: str) -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, "problemId", title, status::text, "lastActiveAt", "createdAt"
                FROM agent_sessions WHERE "userId" = %s ORDER BY "lastActiveAt" DESC LIMIT 30
                """,
                (user_id,),
            )
            return {"sessions": [dict(r) for r in cur.fetchall()]}


@router.get("/agent/sessions/{session_id}")
async def get_session(session_id: str, user_id: str) -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT id, "userId", "problemId", title, status::text, summary FROM agent_sessions WHERE id = %s', (session_id,))
            sess = cur.fetchone()
            if not sess or sess["userId"] != user_id:
                raise AIServiceError("NOT_FOUND", "Session not found", 404)
            cur.execute(
                'SELECT id, role::text, content, "runId", "createdAt" FROM agent_messages WHERE "sessionId" = %s ORDER BY "createdAt" ASC',
                (session_id,),
            )
            msgs = [dict(r) for r in cur.fetchall()]
            cur.execute(
                'SELECT id, status::text, goal, "stepsCount", "toolCallsCount", "agentImpl", "startedAt", "finishedAt" FROM agent_runs WHERE "sessionId" = %s ORDER BY "startedAt" DESC LIMIT 20',
                (session_id,),
            )
            runs = [dict(r) for r in cur.fetchall()]
            cur.execute(
                'SELECT id, "runId", "toolName", preview, status::text, "expiresAt" FROM pending_actions WHERE "sessionId" = %s AND status = \'pending\'',
                (session_id,),
            )
            pending = [dict(r) for r in cur.fetchall()]
    return {"session": dict(sess), "messages": msgs, "runs": runs, "pending_actions": pending}


@router.delete("/agent/sessions/{session_id}")
async def delete_session(session_id: str, user_id: str) -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT "userId" FROM agent_sessions WHERE id = %s', (session_id,))
            sess = cur.fetchone()
            if not sess or sess["userId"] != user_id:
                raise AIServiceError("NOT_FOUND", "Session not found", 404)
            cur.execute('DELETE FROM agent_sessions WHERE id = %s', (session_id,))
            cur.execute(
                """
                INSERT INTO audit_log (id, "actorId", action, "targetType", "targetId", metadata, "createdAt", "updatedAt")
                VALUES (%s, %s, 'agent.session.deleted', 'agent_session', %s, '{}'::jsonb, NOW(), NOW())
                """,
                (str(uuid.uuid4()), user_id, session_id),
            )
        conn.commit()
    return {"deleted": True}


@router.post("/agent/sessions/{session_id}/messages", status_code=202)
async def send_message(session_id: str, body: SendMessageRequest) -> dict[str, Any]:
    if not is_agent_enabled():
        raise AIServiceError("AGENT_DISABLED", "Match Assistant is currently disabled by administrator.", 503)

    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT id, "userId", "problemId", "stateJson" FROM agent_sessions WHERE id = %s', (session_id,))
            sess = cur.fetchone()
            if not sess or sess["userId"] != body.user_id:
                raise AIServiceError("NOT_FOUND", "Session not found", 404)

            cur.execute('SELECT COUNT(*) AS cnt FROM agent_messages WHERE "sessionId" = %s', (session_id,))
            if int((cur.fetchone() or {}).get("cnt", 0)) >= 100:
                raise AIServiceError("SESSION_TOO_LONG", "Session reached 100 messages; please start a new session.", 400)

            cur.execute('SELECT COUNT(*) AS cnt FROM agent_runs WHERE "userId" = %s AND status = \'running\'', (body.user_id,))
            if int((cur.fetchone() or {}).get("cnt", 0)) >= 1:
                raise AIServiceError("CONCURRENT_RUN", "You already have an active assistant run.", 429)

            cur.execute(
                'SELECT COUNT(*) AS cnt FROM agent_runs WHERE "userId" = %s AND "startedAt" >= NOW() - INTERVAL \'1 hour\'',
                (body.user_id,),
            )
            if int((cur.fetchone() or {}).get("cnt", 0)) >= 30:
                raise AIServiceError("RATE_LIMITED", "Hourly assistant run limit (30/hr) reached.", 429)

            run_id = str(uuid.uuid4())
            impl = body.impl or get_settings().AGENT_IMPL
            cur.execute(
                """
                INSERT INTO agent_runs (id, "sessionId", "userId", status, goal, "startedAt", "agentImpl", "pipelineVersion")
                VALUES (%s, %s, %s, 'running'::"AgentRunStatus", %s, NOW(), %s, %s)
                """,
                (run_id, session_id, body.user_id, body.content[:300], impl, get_settings().AGENT_PIPELINE_VERSION),
            )
            cur.execute(
                """
                INSERT INTO agent_messages (id, "sessionId", role, content, "runId", "createdAt")
                VALUES (%s, %s, 'user'::"AgentMessageRole", %s, %s, NOW())
                """,
                (str(uuid.uuid4()), session_id, body.content, run_id),
            )
            cur.execute('UPDATE agent_sessions SET "lastActiveAt" = NOW() WHERE id = %s', (session_id,))
        conn.commit()

    settings = get_settings()
    llm = get_llm_client()
    agent: Any = (
        LangChainReActAgent(llm, embedder=index_manager.embedder)
        if (body.impl or settings.AGENT_IMPL) == "langchain"
        else CustomReActAgent(llm, embedder=index_manager.embedder)
    )
    _ACTIVE_AGENTS[run_id] = agent
    _RUN_EVENTS[run_id] = []

    cfg = AgentRunConfig(
        user_id=body.user_id,
        role=body.role,
        session_id=session_id,
        run_id=run_id,
        request_id=str(uuid.uuid4()),
        problem_id=sess["problemId"],
        max_steps=settings.AGENT_MAX_STEPS,
        max_tool_calls=settings.AGENT_MAX_TOOL_CALLS,
        timeout_s=settings.AGENT_TIMEOUT_S,
        session_state=sess["stateJson"] or {},
    )

    async def _bg() -> None:
        final_ans = ""
        try:
            async for ev in agent.run(cfg, body.content):
                ev_id = len(_RUN_EVENTS[run_id]) + 1
                item = {"id": ev_id, **ev}
                _RUN_EVENTS[run_id].append(item)
                for q in _RUN_SUBSCRIBERS.get(run_id, []):
                    q.put_nowait(item)
                if ev.get("event") == "final":
                    final_ans = str(ev.get("data", {}).get("answer", ""))
            if final_ans:
                with get_pg_conn() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            INSERT INTO agent_messages (id, "sessionId", role, content, "runId", "createdAt")
                            VALUES (%s, %s, 'assistant'::"AgentMessageRole", %s, %s, NOW())
                            """,
                            (str(uuid.uuid4()), session_id, final_ans, run_id),
                        )
                    conn.commit()
        except Exception as exc:
            logger.error("agent_bg_error", run_id=run_id, error=str(exc))
        finally:
            _ACTIVE_AGENTS.pop(run_id, None)

    asyncio.create_task(_bg())
    return {"run_id": run_id}


@router.get("/agent/runs/{run_id}/stream")
async def stream_run(run_id: str, last_event_id: str | None = Header(default=None)) -> StreamingResponse:
    start_idx = int(last_event_id) if last_event_id and last_event_id.isdigit() else 0
    q: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
    _RUN_SUBSCRIBERS.setdefault(run_id, []).append(q)

    async def _gen() -> AsyncIterator[str]:
        try:
            history = _RUN_EVENTS.get(run_id, [])
            for item in history[start_idx:]:
                yield f"id: {item['id']}\nevent: {item['event']}\ndata: {json.dumps(item['data'])}\n\n"
                if item["event"] == "done":
                    return
            while True:
                try:
                    item = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield f"id: {item['id']}\nevent: {item['event']}\ndata: {json.dumps(item['data'])}\n\n"
                    if item["event"] == "done":
                        break
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            subs = _RUN_SUBSCRIBERS.get(run_id, [])
            if q in subs:
                subs.remove(q)

    return StreamingResponse(_gen(), media_type="text/event-stream")


@router.post("/agent/runs/{run_id}/cancel")
async def cancel_run(run_id: str) -> dict[str, Any]:
    ag = _ACTIVE_AGENTS.get(run_id)
    if ag:
        ag.cancel(run_id)
    return {"cancelled": True}


@router.post("/agent/actions/{pending_id}/confirm")
async def confirm_action(pending_id: str, body: ConfirmActionRequest) -> dict[str, Any]:
    res = await confirm_pending_action(pending_id, body.user_id, body.role, edits=body.edits)
    if not res["ok"] and res.get("error") in ("NOT_FOUND", "FORBIDDEN", "EXPIRED", "HASH_MISMATCH", "ALREADY_RESOLVED"):
        code = 403 if res["error"] == "FORBIDDEN" else 404 if res["error"] == "NOT_FOUND" else 409
        raise AIServiceError(str(res["error"]), str(res["error"]), code)
    return res


@router.post("/agent/actions/{pending_id}/reject")
async def reject_action(pending_id: str, body: RejectActionRequest) -> dict[str, Any]:
    res = reject_pending_action(pending_id, body.user_id)
    if not res["ok"]:
        raise AIServiceError(str(res["error"]), str(res["error"]), 400)
    return res


@router.get("/agent/memory")
async def list_memory(user_id: str) -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'SELECT id, scope::text, "problemId", key, value, source::text, "lastUsedAt", "useCount" FROM agent_memory WHERE "userId" = %s ORDER BY "updatedAt" DESC',
                (user_id,),
            )
            return {"memories": [dict(r) for r in cur.fetchall()]}


@router.delete("/agent/memory")
async def clear_memory(user_id: str) -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT "embeddingRef" FROM agent_memory WHERE "userId" = %s', (user_id,))
            refs = [r["embeddingRef"] for r in cur.fetchall() if r["embeddingRef"]]
            cur.execute('DELETE FROM agent_memory WHERE "userId" = %s', (user_id,))
        conn.commit()
    if refs and "memory" in index_manager.stores:
        index_manager.stores["memory"].delete(chunk_ids=refs)
    return {"deleted": len(refs)}


@router.delete("/agent/memory/{mem_id}")
async def delete_memory_item(mem_id: str, user_id: str) -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('DELETE FROM agent_memory WHERE id = %s AND "userId" = %s RETURNING "embeddingRef"', (mem_id, user_id))
            row = cur.fetchone()
            if not row:
                raise AIServiceError("NOT_FOUND", "Memory not found", 404)
        conn.commit()
    if row["embeddingRef"] and "memory" in index_manager.stores:
        index_manager.stores["memory"].delete(chunk_ids=[row["embeddingRef"]])
    return {"deleted": True}


@router.get("/admin/agent/runs")
async def admin_list_runs() -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, "sessionId", "userId", status::text, goal, "stepsCount", "toolCallsCount",
                       "toolErrorsCount", "loopBreak", "llmTokensIn", "llmTokensOut", "agentImpl", "startedAt", "finishedAt"
                FROM agent_runs ORDER BY "startedAt" DESC LIMIT 50
                """
            )
            runs = [dict(r) for r in cur.fetchall()]
    return {"enabled": is_agent_enabled(), "runs": runs}


@router.get("/admin/agent/runs/{run_id}/trace")
async def admin_get_trace(run_id: str) -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT * FROM agent_runs WHERE id = %s', (run_id,))
            run = cur.fetchone()
            if not run:
                raise AIServiceError("NOT_FOUND", "Run not found", 404)
            cur.execute('SELECT * FROM agent_steps WHERE "runId" = %s ORDER BY "stepIndex" ASC', (run_id,))
            steps = [dict(r) for r in cur.fetchall()]
    return {"run": dict(run), "steps": steps}


@router.post("/admin/agent/kill-switch")
async def admin_kill_switch(body: KillSwitchRequest) -> dict[str, Any]:
    global _RUNTIME_KILL_SWITCH
    _RUNTIME_KILL_SWITCH = body.enabled
    return {"enabled": is_agent_enabled()}
