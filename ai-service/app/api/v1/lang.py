"""Phase 11 Language Detection, Transliteration, and Token Fertility API routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.language import compute_token_fertility, detect_language_full, transliterate_text
from app.translation.client import translation_client

router = APIRouter(prefix="/ai/v1", tags=["language"])


class LangDetectRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=20000)


class TransliterateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000)
    from_script: str = Field(default="Latn")
    to_script: str = Field(default="Guru")


class FertilityRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=10000)


class TranslateRequest(BaseModel):
    items: list[str] = Field(..., min_length=1, max_length=25)
    source_lang: str | None = None
    target_lang: str = Field(default="en")
    glossary_version: str = Field(default="v1")
    purpose: str = Field(default="display")
    auth_scope: str = Field(default="public")
    check_back_translation: bool = False


@router.post("/lang/detect")
async def lang_detect(req: LangDetectRequest) -> dict[str, Any]:
    return detect_language_full(req.text)


@router.post("/lang/transliterate")
async def lang_transliterate(req: TransliterateRequest) -> dict[str, Any]:
    return transliterate_text(req.text, req.from_script, req.to_script)


@router.post("/lang/fertility")
async def lang_fertility(req: FertilityRequest) -> dict[str, Any]:
    return compute_token_fertility(req.text)


@router.post("/translate")
async def translate_items(req: TranslateRequest) -> dict[str, Any]:
    results = await translation_client.translate(
        req.items,
        source_lang=req.source_lang,
        target_lang=req.target_lang,
        auth_scope=req.auth_scope,
        glossary_version=req.glossary_version,
        check_back_translation=req.check_back_translation,
    )
    return {"items": [r.to_dict() for r in results], "purpose": req.purpose}
