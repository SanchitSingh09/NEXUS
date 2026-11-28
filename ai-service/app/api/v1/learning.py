from __future__ import annotations

import hashlib
import json
import uuid
from typing import Any

import numpy as np
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.errors import AIServiceError
from app.core.security import verify_service_token
from app.learning.dataset import FEATURE_COLUMNS
from app.learning.service import ranker_service
from app.learning.simulator import simulate_feedback
from app.retrieval.db_loader import get_pg_conn

router = APIRouter(prefix="/ai/v1", tags=["learning"], dependencies=[Depends(verify_service_token)])


class ScoreCandidatesRequest(BaseModel):
    candidates: list[dict[str, Any]]


class SimulateRequest(BaseModel):
    problems: int = Field(default=120, ge=20, le=500)
    seed: int = 7
    noise_only: bool = False


class TrainRequest(BaseModel):
    source: str = "synthetic"


class PromoteRequest(BaseModel):
    reviewer_note: str = Field(min_length=3, max_length=300)


class PreferencePairRequest(BaseModel):
    match_id: str
    chosen: dict[str, Any]
    rejected: dict[str, Any]
    reason_code: str | None = None
    rater_id: str = "admin"
    rater_type: str = "admin"


@router.post("/rank/score")
async def rank_score(body: ScoreCandidatesRequest) -> dict[str, Any]:
    ranker = ranker_service.get_active_ranker()
    if not body.candidates:
        return {"scores": [], "ranker_version": ranker.version, "mode": ranker_service.mode}
    X = np.array([[float(c.get(col, 0.0)) for col in FEATURE_COLUMNS] for c in body.candidates], dtype=np.float64)
    scores = [round(float(s), 4) for s in ranker.score(X)]
    return {"scores": scores, "ranker_version": ranker.version, "mode": ranker_service.mode}


@router.get("/learning/status")
async def learning_status() -> dict[str, Any]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT source, COUNT(*) AS cnt FROM ranking_impressions GROUP BY source')
            imp_counts = {r["source"]: int(r["cnt"]) for r in cur.fetchall()}
            cur.execute('SELECT source, COUNT(*) AS cnt FROM feedback_events GROUP BY source')
            ev_counts = {r["source"]: int(r["cnt"]) for r in cur.fetchall()}
            cur.execute(
                'SELECT id, name, version, algorithm, status, "trainedAt", metrics, notes FROM ranker_models ORDER BY "trainedAt" DESC LIMIT 20'
            )
            models = [dict(r) for r in cur.fetchall()]
            cur.execute('SELECT id, "sourceMix", "nProblems", "nPairs", "createdAt" FROM training_datasets ORDER BY "createdAt" DESC LIMIT 10')
            datasets = [dict(r) for r in cur.fetchall()]
    return {
        "mode": ranker_service.mode,
        "active_ranker": ranker_service.get_active_ranker().version,
        "counts": {"impressions": imp_counts, "events": ev_counts},
        "models": models,
        "datasets": datasets,
    }


@router.post("/learning/simulate")
async def run_simulate(body: SimulateRequest) -> dict[str, Any]:
    return simulate_feedback(n_problems=body.problems, seed=body.seed, noise_only=body.noise_only, persist_db=True)


@router.post("/learning/train")
async def run_train(body: TrainRequest) -> dict[str, Any]:
    return ranker_service.train_and_register(source=body.source)


@router.post("/learning/models/{model_id}/promote")
async def promote_model(model_id: str, body: PromoteRequest) -> dict[str, Any]:
    res = ranker_service.promote_model(model_id, body.reviewer_note)
    if not res.get("ok"):
        raise AIServiceError(str(res.get("error")), str(res), 400)
    return res


@router.post("/learning/rollback")
async def rollback_model() -> dict[str, Any]:
    return ranker_service.rollback_to_baseline()


@router.post("/learning/preferences")
async def record_preference(body: PreferencePairRequest) -> dict[str, Any]:
    r_hash = hashlib.sha256(body.rater_id.encode()).hexdigest()[:16]
    pid = str(uuid.uuid4())
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO explanation_pairs (id, "matchId", chosen, rejected, "reasonCode", "raterHash", "raterType", "createdAt")
                VALUES (%s, %s, %s::jsonb, %s::jsonb, %s, %s, %s, NOW())
                """,
                (pid, body.match_id, json.dumps(body.chosen), json.dumps(body.rejected), body.reason_code, r_hash, body.rater_type),
            )
        conn.commit()
    return {"id": pid}
