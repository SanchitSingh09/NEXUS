"""Service-authenticated ingestion & data authenticity endpoints."""

from __future__ import annotations

import asyncio
from typing import Any

import httpx
import psycopg
from fastapi import APIRouter, BackgroundTasks, Depends
from pydantic import BaseModel, Field
from psycopg.rows import dict_row

from app.config import get_settings
from app.core.errors import AIServiceError
from app.core.security import verify_service_token
from app.ingestion.engine import pause_ingestion_job, run_openalex_ingestion
from app.ingestion.providers import CrossrefVerifier
from app.retrieval.indexer import index_manager

router = APIRouter(
    prefix="/ai/v1/ingestion",
    tags=["Ingestion"],
    dependencies=[Depends(verify_service_token)],
)


class IngestionRunRequest(BaseModel):
    target_works: int = Field(default=100, ge=10, le=2000)
    verify_crossref_sample: int = Field(default=15, ge=0, le=100)
    verify_ror_sample: int = Field(default=10, ge=0, le=50)
    rebuild_index: bool = True


class VerifyDoiRequest(BaseModel):
    doi: str = Field(min_length=4, max_length=200)
    expected_title: str | None = None


@router.get("/overview")
async def ingestion_overview() -> dict[str, Any]:
    settings = get_settings()
    with psycopg.connect(settings.DATABASE_URL, row_factory=dict_row) as conn:
        counts = {
            "researcher_profiles": conn.execute("SELECT count(*) AS c FROM researcher_profiles").fetchone()["c"],
            "expert_profiles": conn.execute("SELECT count(*) AS c FROM expert_profiles").fetchone()["c"],
            "publications": conn.execute("SELECT count(*) AS c FROM publications").fetchone()["c"],
            "projects": conn.execute("SELECT count(*) AS c FROM projects").fetchone()["c"],
            "institutions": conn.execute("SELECT count(*) AS c FROM institutions").fetchone()["c"],
            "demonstration_researchers": conn.execute(
                "SELECT count(*) AS c FROM researcher_profiles rp JOIN users u ON u.id = rp.\"userId\" WHERE u.email LIKE '%@example.com'"
            ).fetchone()["c"],
            "demonstration_publications": conn.execute(
                "SELECT count(*) AS c FROM publications WHERE doi ~* '^10\\.1016/j\\.nexus\\.[0-9]{4}\\.[0-9]+$'"
            ).fetchone()["c"],
            "verified_external_publications": conn.execute(
                "SELECT count(*) AS c FROM external_records WHERE \"entityType\" = 'publication'"
            ).fetchone()["c"],
            "verified_external_researchers": conn.execute(
                "SELECT count(*) AS c FROM external_records WHERE \"entityType\" = 'researcher'"
            ).fetchone()["c"],
            "verified_external_institutions": conn.execute(
                "SELECT count(*) AS c FROM external_records WHERE \"entityType\" = 'institution'"
            ).fetchone()["c"],
        }
        sources = conn.execute(
            'SELECT name, "baseUrl" AS base_url, licence, "rateLimit" AS rate_limit, attribution, enabled, "updatedAt" AS updated_at FROM external_sources ORDER BY name'
        ).fetchall()
        jobs = conn.execute(
            'SELECT id, source, type, status, counters, "startedAt" AS started_at, "finishedAt" AS finished_at, error, "createdAt" AS created_at FROM import_jobs ORDER BY "createdAt" DESC LIMIT 15'
        ).fetchall()

    return {
        "counts": counts,
        "sources": [dict(s) for s in sources],
        "jobs": [dict(j) for j in jobs],
    }


@router.post("/run")
async def trigger_ingestion(body: IngestionRunRequest, background_tasks: BackgroundTasks) -> dict[str, Any]:
    async def _run_and_index():
        await run_openalex_ingestion(
            target_works=body.target_works,
            verify_crossref_sample=body.verify_crossref_sample,
            verify_ror_sample=body.verify_ror_sample,
        )
        if body.rebuild_index:
            index_manager.rebuild_collection("profiles")

    background_tasks.add_task(asyncio.run, _run_and_index())
    return {"status": "queued", "target_works": body.target_works}


@router.post("/{job_id}/pause")
async def pause_job(job_id: str) -> dict[str, Any]:
    pause_ingestion_job(job_id)
    return {"job_id": job_id, "status": "pausing"}


@router.post("/{job_id}/resume")
async def resume_job(job_id: str, background_tasks: BackgroundTasks) -> dict[str, Any]:
    background_tasks.add_task(asyncio.run, run_openalex_ingestion(resume_job_id=job_id))
    return {"job_id": job_id, "status": "resumed"}


@router.post("/verify-doi")
async def verify_doi(body: VerifyDoiRequest) -> dict[str, Any]:
    verifier = CrossrefVerifier()
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await verifier.verify_doi(client, body.doi, expected_title=body.expected_title)
    if not res:
        raise AIServiceError("PROVIDER_UNAVAILABLE", "Crossref verification unavailable", 503)
    return res
