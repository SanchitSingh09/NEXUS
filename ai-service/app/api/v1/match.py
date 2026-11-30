from __future__ import annotations

import asyncio
import json
from typing import Any

from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, Header
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.config import get_settings
from app.core.errors import AIServiceError
from app.core.security import verify_service_token
from app.llm.factory import get_llm_client
from app.rag.evidence import build_evidence_pack
from app.rag.generator import generate_explanation
from app.rag.pipeline import (
    _build_problem_structure,
    _cache_get,
    _cache_put,
    _compute_cache_key,
    _fetch_problem_row,
    _fetch_profile_details,
    match_run_manager,
)
from app.rag.prompts import PROMPT_VERSION_G1, PROMPT_VERSION_G2
from app.retrieval.db_loader import get_pg_conn
from app.retrieval.indexer import index_manager
from app.verification.grounding import verify_explanation

router = APIRouter(prefix="/ai/v1/match", tags=["match"], dependencies=[Depends(verify_service_token)])


class MatchRunRequest(BaseModel):
    problem_id: str
    requested_by: str = "system"
    k: int = Field(default=8, ge=1, le=30)
    filters: dict[str, Any] = Field(default_factory=dict)
    force_refresh: bool = False
    rerank_strategy: str | None = None
    generation_variant: str = "g1"


class MatchExplainRequest(BaseModel):
    problem_id: str
    profile_id: str
    profile_type: str = "researcher"
    match_id: str | None = None
    force_refresh: bool = False
    generation_variant: str = "g1"


@router.post("/run", status_code=202)
async def start_match_run(
    body: MatchRunRequest,
    x_idempotency_key: str | None = Header(default=None),
) -> dict[str, Any]:
    run_id = match_run_manager.start_run(
        problem_id=body.problem_id,
        requested_by=body.requested_by,
        k=body.k,
        filters=body.filters,
        force_refresh=body.force_refresh,
        idempotency_key=x_idempotency_key,
        rerank_strategy=body.rerank_strategy,
        generation_variant=body.generation_variant,
    )
    return {"run_id": run_id}


@router.get("/run/{run_id}")
async def get_match_run(run_id: str) -> dict[str, Any]:
    st = match_run_manager.get_status(run_id)
    if not st:
        raise AIServiceError("NOT_FOUND", "Match run not found", 404)
    return st


@router.get("/run/{run_id}/stream")
async def stream_match_run(run_id: str) -> StreamingResponse:
    st = match_run_manager.get_status(run_id)
    if not st:
        raise AIServiceError("NOT_FOUND", "Match run not found", 404)

    q = match_run_manager.subscribe(run_id)

    async def _gen():
        try:
            for item in st.get("partial_results", []):
                yield f"event: explanation_ready\ndata: {json.dumps(item)}\n\n"
            if st["status"] in ("done", "partial", "failed"):
                yield f"event: {st['status']}\ndata: {json.dumps(st)}\n\n"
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
            match_run_manager.unsubscribe(run_id, q)

    return StreamingResponse(_gen(), media_type="text/event-stream")


@router.post("/explain")
async def explain_single_match(body: MatchExplainRequest) -> dict[str, Any]:
    settings = get_settings()
    problem_row = _fetch_problem_row(body.problem_id)
    if not problem_row:
        raise AIServiceError("NOT_FOUND", "Problem not found", 404)
    profs = _fetch_profile_details([(body.profile_id, body.profile_type)])
    p_row = profs.get(body.profile_id)
    if not p_row:
        raise AIServiceError("NOT_FOUND", "Profile not found or not discoverable", 404)

    ps, problem_hash = _build_problem_structure(problem_row)
    store = index_manager.stores.get("profiles")
    chunks: list[dict[str, Any]] = []
    if store is not None:
        qvec = index_manager.embedder.embed_query(ps["title"] + " " + ps["summary"])
        res = store.search(qvec, k=30, flt={"profile_id": body.profile_id})
        chunks = [{"chunk_id": h.chunk_id, "score": h.score, "text": h.metadata.get("text", ""), "metadata": h.metadata} for h in res.hits]

    pack = build_evidence_pack(p_row, chunks, required_skills=ps.get("required_skills"), embedder=index_manager.embedder)
    if not pack:
        raise AIServiceError("FORBIDDEN", "Profile is not discoverable", 403)

    ev_payload = [
        {
            "id": e.id,
            "chunk_id": e.chunk_id,
            "source_type": e.source_type,
            "source_id": e.source_id,
            "year": e.year,
            "display_label": e.display_label,
            "text_snippet": e.text,
            "similarity": e.similarity,
        }
        for e in pack.evidence
    ]
    facts_payload = [{"id": f.id, "label": f.label, "text": f.text} for f in pack.facts]
    prompt_ver = PROMPT_VERSION_G2 if body.generation_variant == "g2" else PROMPT_VERSION_G1
    cache_key = _compute_cache_key(
        problem_hash,
        pack.profile_hash,
        prompt_ver,
        settings.LLM_MODEL,
        settings.MATCH_PIPELINE_VERSION,
    )

    if not body.force_refresh:
        cached = _cache_get(cache_key)
        if cached is not None:
            expl_status = cached.get("explanation_status", "generated")
            rationale_json = cached.get("rationale") or {"facts": facts_payload}
            if body.match_id:
                with get_pg_conn() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            UPDATE matches
                            SET rationale = %s::jsonb, "explanationStatus" = %s::"ExplanationStatus", evidence = %s::jsonb
                            WHERE id = %s AND "problemId" = %s
                            """,
                            (json.dumps(rationale_json), expl_status, json.dumps(ev_payload), body.match_id, body.problem_id),
                        )
                    conn.commit()
            return {
                "explanation_status": expl_status,
                "rationale": rationale_json,
                "evidence": ev_payload,
                "cache_hit": True,
            }

    llm = get_llm_client()
    out = await generate_explanation(llm, ps, pack, variant=body.generation_variant, timeout=25.0)
    if out.explanation is None:
        next_retry_at = (
            (datetime.now(timezone.utc) + timedelta(seconds=float(out.retry_after_s))).isoformat()
            if out.retryable and out.retry_after_s
            else None
        )
        rationale_json = {
            "facts": facts_payload,
            "error_category": out.error_category or "UNKNOWN_INTERNAL_ERROR",
            "retryable": out.retryable,
            "attempt_count": out.attempt_count,
            "last_attempt_at": datetime.now(timezone.utc).isoformat(),
            "next_retry_at": next_retry_at,
            "content_fingerprint": cache_key,
        }
        if body.match_id:
            with get_pg_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE matches
                        SET rationale = %s::jsonb, "explanationStatus" = 'generation_failed'::"ExplanationStatus"
                        WHERE id = %s AND "problemId" = %s
                        """,
                        (json.dumps(rationale_json), body.match_id, body.problem_id),
                    )
                conn.commit()
        return {
            "explanation_status": "generation_failed",
            "rationale": rationale_json,
            "evidence": ev_payload,
            "error_category": out.error_category,
            "retryable": out.retryable,
            "next_retry_at": next_retry_at,
        }

    ver = verify_explanation(
        out.explanation,
        pack.id_to_text,
        embedder=index_manager.embedder,
        semantic_threshold=settings.SEMANTIC_SUPPORT_THRESHOLD,
        nli_threshold=settings.NLI_ENTAILMENT_THRESHOLD,
        use_nli=True,
        nli_model_name=settings.NLI_MODEL_NAME,
    )
    expl_status = ver.explanation_status
    rationale_json = {
        **ver.explanation.model_dump(),
        "facts": facts_payload,
        "content_fingerprint": cache_key,
        "verification": [
            {
                "claim": r.claim.get("text"),
                "passed": r.passed,
                "semantic_score": r.semantic_score,
                "entailment_score": r.entailment_score,
                "drop_reason": r.drop_reason,
            }
            for r in ver.all_records
        ],
    }
    if expl_status in ("generated", "low_evidence"):
        _cache_put(cache_key, {"rationale": rationale_json, "explanation_status": expl_status})

    if body.match_id:
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE matches
                    SET rationale = %s::jsonb, "explanationStatus" = %s::"ExplanationStatus", evidence = %s::jsonb
                    WHERE id = %s AND "problemId" = %s
                    """,
                    (json.dumps(rationale_json), expl_status, json.dumps(ev_payload), body.match_id, body.problem_id),
                )
            conn.commit()

    return {
        "explanation_status": expl_status,
        "rationale": rationale_json,
        "evidence": ev_payload,
        "cache_hit": False,
    }
