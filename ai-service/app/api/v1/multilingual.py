"""FastAPI router for Phase 5 Multilingual Detection, Canonicalization & Translation."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.security import verify_service_token
from app.schemas.multilingual import MultilingualProcessRequest, MultilingualProcessResponse
from app.services.multilingual_service import process_multilingual_text

router = APIRouter(prefix="/ai/v1/multilingual", tags=["multilingual"])


@router.post(
    "/process",
    response_model=MultilingualProcessResponse,
    dependencies=[Depends(verify_service_token)],
)
async def process_multilingual(payload: MultilingualProcessRequest) -> MultilingualProcessResponse:
    return await process_multilingual_text(payload)
