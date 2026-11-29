"""Pydantic schemas for Phase 5 Multilingual Processing, Translation & Provenance."""
from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


DetectionStatusType = Literal[
    "detected",
    "multiple_languages",
    "uncertain",
    "unsupported",
    "insufficient_content",
]


class MultilingualProcessRequest(BaseModel):
    source_text: str = Field(min_length=1, max_length=30000)
    expected_language: str = Field(default="auto", max_length=16)
    target_display_language: str = Field(default="en", max_length=16)
    canonical_language: str = Field(default="en", max_length=16)
    submission_id: str | None = None
    force_reprocess: bool = False


class LanguageDetectionInfo(BaseModel):
    detected_language_code: str
    detected_language_name: str
    detection_method: str
    detection_status: DetectionStatusType
    multiple_languages_present: bool = False
    detected_languages: list[str] = Field(default_factory=list)
    direction: Literal["ltr", "rtl"] = "ltr"
    supported_for_recognition: bool = True
    supported_for_translation: bool = True
    supported_for_analysis: bool = True
    uncertainty_note: str | None = None


class TranslationProvenance(BaseModel):
    source_fingerprint: str
    original_language: str
    target_language: str
    translation_version: str
    model_id: str
    prompt_version: str
    created_at: str
    user_confirmed: bool = False


class MultilingualLLMOutput(BaseModel):
    detected_language_code: str = "en"
    detected_language_name: str = "English"
    multiple_languages_present: bool = False
    detected_languages: list[str] = Field(default_factory=list)
    canonical_text: str = ""
    display_translation: str = ""
    preserved_terms: list[str] = Field(default_factory=list)
    uncertainty_notes: list[str] = Field(default_factory=list)


class MultilingualProcessResponse(BaseModel):
    original_text: str
    nfc_normalized_text: str
    language_detection: LanguageDetectionInfo
    language_mismatch_warning: str | None = None
    canonical_text: str | None = None
    canonical_language: str = "en"
    display_translation: str | None = None
    target_display_language: str = "en"
    translation_status: Literal["completed", "not_needed", "pending", "failed"] = "not_needed"
    preserved_terms: list[str] = Field(default_factory=list)
    uncertainty_notes: list[str] = Field(default_factory=list)
    provenance: TranslationProvenance | None = None
    meta: dict = Field(default_factory=dict)
