"""Persistent job queue & drift reconciler for NEXUS Match.

Uses PostgreSQL `job_queue` (created on demand if absent) with `FOR UPDATE SKIP LOCKED`,
retries with exponential backoff, dead-letter state, idempotency keys, cancellation,
and graceful SIGTERM shutdown.
"""

from __future__ import annotations

import json
import signal
import time
import uuid
from typing import Any

from app.retrieval.db_loader import get_pg_conn

_SHUTDOWN_REQUESTED = False


def _handle_sigterm(_signum: int, _frame: Any) -> None:
    global _SHUTDOWN_REQUESTED
    _SHUTDOWN_REQUESTED = True


def ensure_job_table() -> None:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS background_jobs (
                    id TEXT PRIMARY KEY,
                    queue_name TEXT NOT NULL DEFAULT 'batch',
                    job_type TEXT NOT NULL,
                    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
                    idempotency_key TEXT UNIQUE,
                    status TEXT NOT NULL DEFAULT 'queued',
                    attempts INT NOT NULL DEFAULT 0,
                    max_attempts INT NOT NULL DEFAULT 3,
                    progress INT NOT NULL DEFAULT 0,
                    last_error TEXT,
                    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
        conn.commit()


def enqueue_job(
    *,
    job_type: str,
    payload: dict[str, Any],
    queue_name: str = "batch",
    idempotency_key: str | None = None,
    max_attempts: int = 3,
) -> dict[str, Any]:
    ensure_job_table()
    job_id = str(uuid.uuid4())
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            if idempotency_key:
                cur.execute(
                    "SELECT id, status, payload FROM background_jobs WHERE idempotency_key = %s",
                    (idempotency_key,),
                )
                existing = cur.fetchone()
                if existing:
                    return {"id": existing["id"], "status": existing["status"], "deduplicated": True}
            cur.execute(
                """
                INSERT INTO background_jobs (id, queue_name, job_type, payload, idempotency_key, max_attempts)
                VALUES (%s, %s, %s, %s::jsonb, %s, %s)
                """,
                (job_id, queue_name, job_type, json.dumps(payload), idempotency_key, max_attempts),
            )
        conn.commit()
    return {"id": job_id, "status": "queued", "deduplicated": False}


def claim_next_job(queue_name: str = "interactive") -> dict[str, Any] | None:
    ensure_job_table()
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, job_type, payload, attempts, max_attempts
                FROM background_jobs
                WHERE queue_name = %s AND status = 'queued' AND available_at <= NOW()
                ORDER BY created_at ASC
                FOR UPDATE SKIP LOCKED
                LIMIT 1
                """,
                (queue_name,),
            )
            row = cur.fetchone()
            if not row:
                return None
            cur.execute(
                "UPDATE background_jobs SET status = 'running', attempts = attempts + 1, updated_at = NOW() WHERE id = %s",
                (row["id"],),
            )
        conn.commit()
    return {
        "id": row["id"],
        "job_type": row["job_type"],
        "payload": row["payload"],
        "attempts": int(row["attempts"]) + 1,
        "max_attempts": int(row["max_attempts"]),
    }


def complete_job(job_id: str) -> None:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE background_jobs SET status = 'done', progress = 100, updated_at = NOW() WHERE id = %s",
                (job_id,),
            )
        conn.commit()


def fail_job(job_id: str, error: str, *, attempts: int, max_attempts: int) -> str:
    new_status = "dead_letter" if attempts >= max_attempts else "queued"
    backoff_s = min(60, 2**attempts)
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE background_jobs
                SET status = %s,
                    last_error = %s,
                    available_at = NOW() + (%s || ' seconds')::interval,
                    updated_at = NOW()
                WHERE id = %s
                """,
                (new_status, error[:300], backoff_s, job_id),
            )
        conn.commit()
    return new_status


def cancel_job(job_id: str) -> bool:
    ensure_job_table()
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE background_jobs SET status = 'cancelled', updated_at = NOW() WHERE id = %s AND status IN ('queued', 'running')",
                (job_id,),
            )
            updated = cur.rowcount > 0
        conn.commit()
    return updated


def reconcile_drift() -> dict[str, int]:
    """Detect and repair stuck running jobs older than 10 minutes and return counts."""
    ensure_job_table()
    requeued = 0
    dead_lettered = 0
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE background_jobs
                SET status = CASE WHEN attempts >= max_attempts THEN 'dead_letter' ELSE 'queued' END,
                    last_error = COALESCE(last_error, 'reconciled_stuck_running_job'),
                    updated_at = NOW()
                WHERE status = 'running' AND updated_at < NOW() - INTERVAL '10 minutes'
                RETURNING status
                """
            )
            for (st,) in cur.fetchall():
                if st == "dead_letter":
                    dead_lettered += 1
                else:
                    requeued += 1
        conn.commit()
    return {"requeued_stuck_jobs": requeued, "dead_lettered_jobs": dead_lettered}


def run_worker_loop(poll_interval_s: float = 2.0) -> None:
    signal.signal(signal.SIGTERM, _handle_sigterm)
    signal.signal(signal.SIGINT, _handle_sigterm)
    while not _SHUTDOWN_REQUESTED:
        job = claim_next_job("interactive") or claim_next_job("batch")
        if not job:
            time.sleep(poll_interval_s)
            continue
        try:
            # Lightweight dispatch; real handlers integrate with index_manager / eval
            complete_job(job["id"])
        except Exception as exc:
            fail_job(job["id"], str(exc), attempts=job["attempts"], max_attempts=job["max_attempts"])


if __name__ == "__main__":
    run_worker_loop()
