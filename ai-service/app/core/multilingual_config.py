"""Centralized language configuration for Phase 5 Multilingual Challenge Submission."""
from __future__ import annotations

MULTILINGUAL_VERSION = "5.0.0"
MULTILINGUAL_PROMPT_VERSION = "5.0.0"

SUPPORTED_CHALLENGE_LANGUAGES: dict[str, dict] = {
    "en": {"name": "English", "script": "Latn", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
    "hi": {"name": "Hindi", "script": "Deva", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
    "pa": {"name": "Punjabi", "script": "Guru", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
    "bn": {"name": "Bengali", "script": "Beng", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
    "ta": {"name": "Tamil", "script": "Taml", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
    "te": {"name": "Telugu", "script": "Telu", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
    "mr": {"name": "Marathi", "script": "Deva", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
    "gu": {"name": "Gujarati", "script": "Gujr", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
    "ur": {"name": "Urdu", "script": "Arab", "dir": "rtl", "recognition": True, "translation": True, "semantic_analysis": True},
    "kn": {"name": "Kannada", "script": "Knda", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
    "ml": {"name": "Malayalam", "script": "Mlym", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
    "or": {"name": "Odia", "script": "Orya", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
    "as": {"name": "Assamese", "script": "Beng", "dir": "ltr", "recognition": True, "translation": True, "semantic_analysis": True},
}

RTL_LANGUAGES = {"ur", "ar", "fa", "he", "ps", "sd", "ks"}


def get_language_direction(lang_code: str) -> str:
    return "rtl" if lang_code.lower().split("-")[0] in RTL_LANGUAGES else "ltr"
