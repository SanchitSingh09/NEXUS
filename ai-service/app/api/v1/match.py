from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import APIRouter, Depends, Header
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core.errors import AIServiceError
from app.core.security import verify_service_token
from app.llm.factory import get_llm_client
from app.rag.evidence import build_evidence_pack
from app.rag.generator import generate_explanation
from app.rag.pipeline import _build_problem_structure, _fetch_problem_row, _fetch_profile_details, match_run_manager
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
    problem_row = _fetch_problem_row(body.problem_id)
    if not problem_row:
        raise AIServiceError("NOT_FOUND", "Problem not found", 404)
    profs = _fetch_profile_details([(body.profile_id, body.profile_type)])
    p_row = profs.get(body.profile_id)
    if not p_row:
        raise AIServiceError("NOT_FOUND", "Profile not found or not discoverable", 404)

    ps, _ = _build_problem_structure(problem_row)
    store = index_manager.stores.get("profiles")
    chunks: list[dict[str, Any]] = []
    if store is not None:
        qvec = index_manager.embedder.embed_query(ps["title"] + " " + ps["summary"])
        res = store.search(qvec, k=30, flt={"profile_id": body.profile_id})
        chunks = [{"chunk_id": h.chunk_id, "score": h.score, "text": h.metadata.get("text", ""), "metadata": h.metadata} for h in res.hits]

    pack = build_evidence_pack(p_row, chunks, required_skills=ps.get("required_skills"), embedder=index_manager.embedder)
    if not pack:
        raise AIServiceError("FORBIDDEN", "Profile is not discoverable", 403)

    llm = get_llm_client()
    out = await generate_explanation(llm, ps, pack)
    if out.explanation is None:
        return {"explanation_status": "generation_failed", "rationale": {"facts": [f.__dict__ for f in pack.facts]}}
    ver = verify_explanation(out.explanation, pack.id_to_text, embedder=index_manager.embedder)
    return {
        "explanation_status": ver.explanation_status,
        "rationale": ver.explanation.model_dump(),
        "evidence": [e.__dict__ for e in pack.evidence],
    }
