"""Phase 9 Operations, Metrics, Degradation, Queue, and Reconciliation API routes."""

from __future__ import annotations

import os
from typing import Any

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field

from app.core.observability import metrics_registry
from app.core.resilience import llm_queue, resilience_manager, scoped_cache
from app.jobs.worker import cancel_job, enqueue_job, ensure_job_table, reconcile_drift
from app.retrieval.db_loader import get_pg_conn

router = APIRouter(tags=["operations"])


class DegradationOverrideRequest(BaseModel):
    level: int | None = Field(default=None, ge=0, le=5)
    reason: str | None = Field(default=None, max_length=200)


class EnqueueJobRequest(BaseModel):
    job_type: str
    payload: dict[str, Any] = Field(default_factory=dict)
    queue_name: str = "batch"
    idempotency_key: str | None = None


@router.get("/metrics")
async def prometheus_metrics() -> Response:
    return Response(content=metrics_registry.render_prometheus(), media_type="text/plain; version=0.0.4")


@router.get("/ai/v1/ops/status")
async def ops_status() -> dict[str, Any]:
    level, reason = resilience_manager.current_level()
    return {
        "git_sha": os.getenv("GIT_SHA", "local"),
        "degradation": {"level": level, "reason": reason, "manual_override": resilience_manager.manual_level is not None},
        "breakers": {
            k: {"state": b.state, "failures": b.failures, "last_error": b.last_error}
            for k, b in resilience_manager.breakers.items()
        },
        "llm_queue": {
            "depth": llm_queue.queue_depth,
            "max_concurrency": llm_queue.max_concurrency,
            "shed_count": llm_queue.shed_count,
        },
        "cache": {"hit_rate": scoped_cache.hit_rate, "hits": scoped_cache.hits, "misses": scoped_cache.misses},
        "safety_counters": {
            "canary_leaks": metrics_registry.canary_leaks_total,
            "unconfirmed_side_effects": metrics_registry.unconfirmed_side_effects_total,
            "constraint_violations": metrics_registry.constraint_violations_total,
        },
    }


@router.post("/ai/v1/ops/degradation")
async def set_degradation(req: DegradationOverrideRequest) -> dict[str, Any]:
    resilience_manager.manual_level = req.level
    resilience_manager.manual_reason = req.reason
    level, reason = resilience_manager.current_level()
    return {"level": level, "reason": reason}


@router.post("/ai/v1/ops/reconcile")
async def trigger_reconcile() -> dict[str, Any]:
    return reconcile_drift()


@router.get("/ai/v1/ops/jobs")
async def list_jobs() -> dict[str, Any]:
    try:
        ensure_job_table()
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, queue_name, job_type, status, attempts, max_attempts, progress, last_error, created_at
                    FROM background_jobs
                    ORDER BY created_at DESC
                    LIMIT 30
                    """
                )
                rows = [
                    {
                        "id": r["id"],
                        "queue_name": r["queue_name"],
                        "job_type": r["job_type"],
                        "status": r["status"],
                        "attempts": r["attempts"],
                        "max_attempts": r["max_attempts"],
                        "progress": r["progress"],
                        "last_error": r["last_error"],
                        "created_at": r["created_at"].isoformat() if r["created_at"] else None,
                    }
                    for r in cur.fetchall()
                ]
        return {"jobs": rows}
    except Exception as exc:
        return {"jobs": [], "error": str(exc)[:120]}


@router.post("/ai/v1/ops/jobs")
async def create_job(req: EnqueueJobRequest) -> dict[str, Any]:
    return enqueue_job(
        job_type=req.job_type,
        payload=req.payload,
        queue_name=req.queue_name,
        idempotency_key=req.idempotency_key,
    )


@router.post("/ai/v1/ops/jobs/{job_id}/cancel")
async def cancel_job_route(job_id: str) -> dict[str, Any]:
    return {"cancelled": cancel_job(job_id)}
