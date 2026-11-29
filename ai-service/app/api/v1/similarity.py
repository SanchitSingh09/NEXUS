"""FastAPI router for Phase 8 Similar Challenge Discovery & Relationship Comparison."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.security import verify_service_token
from app.schemas.similarity import ChallengeSimilarityRequest, ChallengeSimilarityResponse
from app.services.similarity_service import discover_similar_challenges

router = APIRouter(prefix="/ai/v1/similarity", tags=["challenge-similarity"])


@router.post(
    "/challenges",
    response_model=ChallengeSimilarityResponse,
    dependencies=[Depends(verify_service_token)],
)
async def compare_challenges(payload: ChallengeSimilarityRequest) -> ChallengeSimilarityResponse:
    return await discover_similar_challenges(payload)
