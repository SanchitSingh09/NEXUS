"""FastAPI router for Phase 6 Guided Challenge Creation & Improvement."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.security import verify_service_token
from app.schemas.guided import (
    GuidedAssessRequest,
    GuidedAssessResponse,
    GuidedImproveRequest,
    GuidedImproveResponse,
)
from app.services.guided_service import assess_and_generate_questions, improve_challenge_description

router = APIRouter(prefix="/ai/v1/guided", tags=["guided-creation"])


@router.post(
    "/assess",
    response_model=GuidedAssessResponse,
    dependencies=[Depends(verify_service_token)],
)
async def guided_assess(payload: GuidedAssessRequest) -> GuidedAssessResponse:
    return await assess_and_generate_questions(payload)


@router.post(
    "/improve",
    response_model=GuidedImproveResponse,
    dependencies=[Depends(verify_service_token)],
)
async def guided_improve(payload: GuidedImproveRequest) -> GuidedImproveResponse:
    return await improve_challenge_description(payload)
