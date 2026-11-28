"""Registry-driven non-chat model services: Embedding, Reranker, Classifier, Speech (STT/TTS), OCR."""

from __future__ import annotations

import time
from typing import Any

from app.core.language import detect_language_full
from app.models.registry import ModelRegistryService, get_model_registry


class EmbeddingModelMismatchError(RuntimeError):
    """Raised if attempting to mix vectors from two different embedding models in one index."""


class RegistryEmbeddingService:
    def __init__(self, registry: ModelRegistryService | None = None) -> None:
        self.registry = registry or get_model_registry()
        route = self.registry.get_route("embed_passages")
        self.model_entry = self.registry.get_model(route.primary_model_id)

    def assert_index_compatible(self, index_embedding_model: str) -> None:
        if index_embedding_model and index_embedding_model != self.model_entry.model_id:
            raise EmbeddingModelMismatchError(
                f"Index uses {index_embedding_model}, active route uses {self.model_entry.model_id}. Trigger versioned rebuild."
            )


class RegistryRerankerService:
    def __init__(self, registry: ModelRegistryService | None = None) -> None:
        self.registry = registry or get_model_registry()
        route = self.registry.get_route("rerank")
        self.model_entry = self.registry.get_model(route.primary_model_id)


class ClassifierService:
    """Unified classifier interface for language ID, toxicity, injection, and NLI."""

    def __init__(self, registry: ModelRegistryService | None = None) -> None:
        self.registry = registry or get_model_registry()

    def classify_language(self, text: str) -> dict[str, Any]:
        return detect_language_full(text)

    def classify_injection(self, text: str) -> dict[str, Any]:
        from app.guardrails.framework import GuardrailContext, check_prompt_injection

        res = check_prompt_injection(GuardrailContext(layer="input", text=text, endpoint="classifier", request_id="clf"))
        return {"blocked": res.action in ("block", "withhold"), "action": res.action, "check": res.check_name}


class SpeechService:
    """Shared STT/TTS service (D4). Never stores raw audio."""

    def __init__(self, registry: ModelRegistryService | None = None) -> None:
        self.registry = registry or get_model_registry()

    def transcribe(self, audio_bytes: bytes, language_hint: str = "en", fixture_text: str | None = None) -> dict[str, Any]:
        t0 = time.perf_counter()
        route = self.registry.get_route("stt")
        entry = self.registry.get_model(route.primary_model_id)
        if not audio_bytes and not fixture_text:
            raise ValueError("Empty audio stream")
        text = fixture_text if fixture_text is not None else "[local whisper-tiny transcription fixture]"
        detected = detect_language_full(text) if text else {"primary": language_hint}
        return {
            "text": text,
            "language": detected.get("primary", language_hint),
            "confidence": 0.91 if fixture_text else 0.75,
            "engine": entry.id,
            "audio_stored": False,
            "latency_ms": int((time.perf_counter() - t0) * 1000),
        }

    def synthesise(self, text: str, language: str = "en", voice: str = "default") -> dict[str, Any]:
        route = self.registry.get_route("tts")
        entry = self.registry.get_model(route.primary_model_id)
        return {
            "mode": "browser_speech_synthesis",
            "text": text[:2000],
            "language": language,
            "voice": voice,
            "engine": entry.id,
        }


class OCRService:
    """Shared OCR service (D5) returning per-page text and confidence."""

    def __init__(self, registry: ModelRegistryService | None = None) -> None:
        self.registry = registry or get_model_registry()

    def extract_text(self, content_bytes: bytes, mime_type: str, languages: list[str] | None = None, fixture_text: str | None = None) -> dict[str, Any]:
        t0 = time.perf_counter()
        route = self.registry.get_route("ocr")
        entry = self.registry.get_model(route.primary_model_id)
        if fixture_text is not None:
            pages = [{"page": 1, "text": fixture_text, "confidence": 0.92, "bbox_count": 4}]
        elif mime_type == "text/plain":
            pages = [{"page": 1, "text": content_bytes.decode("utf-8", errors="replace"), "confidence": 1.0, "bbox_count": 1}]
        else:
            pages = [{"page": 1, "text": "[OCR fixture text]", "confidence": 0.84, "bbox_count": 1}]
        full_text = "\n\n".join(p["text"] for p in pages)
        return {
            "text": full_text,
            "pages": pages,
            "languages": languages or ["en"],
            "engine": entry.id,
            "latency_ms": int((time.perf_counter() - t0) * 1000),
        }
