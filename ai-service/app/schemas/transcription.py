"""Structured schemas for Gemini multimodal handwritten transcription."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class TranscribedPage(BaseModel):
    page_number: int = Field(ge=1)
    asset_id: str | None = None
    transcribed_text: str = Field(default="")
    uncertain_portions: list[str] = Field(default_factory=list, max_length=20)
    unreadable_sections: list[str] = Field(default_factory=list, max_length=20)
    quality_notes: list[str] = Field(default_factory=list, max_length=10)


class HandwrittenTranscriptionResult(BaseModel):
    extraction_status: Literal["success", "partial_success", "unreadable_image", "unsupported_content"]
    language_detected: str = Field(default="en", max_length=32)
    combined_transcription: str = Field(default="")
    pages: list[TranscribedPage] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list, max_length=20)
