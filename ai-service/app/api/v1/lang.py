"""Phase 11 Language Detection, Transliteration, and Token Fertility API routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.language import compute_token_fertility, detect_language_full, transliterate_text

router = APIRouter(prefix="/ai/v1/lang", tags=["language"])


class LangDetectRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=20000)


class TransliterateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000)
    from_script: str = Field(default="Latn")
    to_script: str = Field(default="Guru")


class FertilityRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=10000)


@router.post("/detect")
async def lang_detect(req: LangDetectRequest) -> dict[str, Any]:
    return detect_language_full(req.text)


@router.post("/transliterate")
async def lang_transliterate(req: TransliterateRequest) -> dict[str, Any]:
    return transliterate_text(req.text, req.from_script, req.to_script)


@router.post("/fertility")
async def lang_fertility(req: FertilityRequest) -> dict[str, Any]:
    return compute_token_fertility(req.text)
