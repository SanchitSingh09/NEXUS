"""Phase 2 tests: image validation, EXIF stripping, quality detection, and multimodal transcription."""

from __future__ import annotations

import base64
import io
import json

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import get_settings
from app.llm.base import LLMResult
from app.llm.errors import LLMQuotaExhausted
from app.llm.factory import get_llm_client
from app.llm.gemini import GeminiLLMClient
from app.main import app
from app.services.image_prep import ImageValidationError, preprocess_handwritten_image


def _make_test_image_bytes(fmt: str = "PNG", size: tuple[int, int] = (800, 600), color: tuple[int, int, int] = (240, 240, 240)) -> bytes:
    img = Image.new("RGB", size, color=color)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def test_image_prep_validates_formats_strips_exif_and_rotates():
    for fmt in ("PNG", "JPEG", "WEBP"):
        raw = _make_test_image_bytes(fmt=fmt, size=(900, 700))
        prep = preprocess_handwritten_image(raw, rotation_deg=90)
        assert prep.mime_type == "image/jpeg"
        assert prep.width == 700
        assert prep.height == 900
        with Image.open(io.BytesIO(prep.clean_bytes)) as out_img:
            assert out_img.getexif() == {} or len(out_img.getexif()) == 0


def test_image_prep_rejects_corrupted_and_tiny_images():
    with pytest.raises(ImageValidationError) as exc_corrupt:
        preprocess_handwritten_image(b"not-an-image-at-all")
    assert exc_corrupt.value.code == "CORRUPTED_IMAGE"

    tiny = _make_test_image_bytes(size=(32, 32))
    with pytest.raises(ImageValidationError) as exc_tiny:
        preprocess_handwritten_image(tiny)
    assert exc_tiny.value.code == "IMAGE_TOO_SMALL"


def test_image_prep_detects_low_resolution_and_dark_quality():
    dark_low = _make_test_image_bytes(size=(300, 300), color=(15, 15, 15))
    prep = preprocess_handwritten_image(dark_low)
    assert "low_resolution" in prep.quality_issues
    assert "poor_illumination" in prep.quality_issues
    assert len(prep.quality_warnings) >= 2


def test_transcribe_images_endpoint_multipage_and_quota_error(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-for-unit-mock")
    get_settings.cache_clear()
    get_llm_client.cache_clear()

    client = get_llm_client()
    assert isinstance(client, GeminiLLMClient)

    async def _fake_multimodal(**kwargs):
        return LLMResult(
            text=json.dumps(
                {
                    "extraction_status": "partial_success",
                    "language_detected": "en",
                    "combined_transcription": "Page 1: Rural wells have high fluoride.\n\nPage 2: Need low-cost filters [uncertain: activated].",
                    "pages": [
                        {
                            "page_number": 1,
                            "transcribed_text": "Rural wells have high fluoride.",
                            "uncertain_portions": [],
                            "unreadable_sections": [],
                            "quality_notes": [],
                        },
                        {
                            "page_number": 2,
                            "transcribed_text": "Need low-cost filters [uncertain: activated].",
                            "uncertain_portions": ["activated"],
                            "unreadable_sections": [],
                            "quality_notes": [],
                        },
                    ],
                    "warnings": [],
                }
            ),
            model="gemini-3.1-flash-lite",
            prompt_tokens=300,
            completion_tokens=90,
            latency_ms=420,
        )

    monkeypatch.setattr(client, "generate_multimodal", _fake_multimodal)
    secret = get_settings().SERVICE_SHARED_SECRET
    b64 = base64.b64encode(_make_test_image_bytes(fmt="PNG", size=(800, 600))).decode()

    with TestClient(app) as tc:
        # Unauthenticated rejected
        unauth = tc.post(
            "/ai/v1/submissions/transcribe-images",
            json={"submission_id": "sub-1", "pages": [{"asset_id": "a1", "page_number": 1, "image_base64": b64, "mime_type": "image/png"}]},
        )
        assert unauth.status_code == 401

        res = tc.post(
            "/ai/v1/submissions/transcribe-images",
            headers={"X-Service-Token": secret},
            json={
                "submission_id": "sub-1",
                "pages": [
                    {"asset_id": "a2", "page_number": 2, "image_base64": b64, "mime_type": "image/png"},
                    {"asset_id": "a1", "page_number": 1, "image_base64": b64, "mime_type": "image/png"},
                ],
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["transcription"]["extraction_status"] == "partial_success"
        assert body["transcription"]["pages"][0]["asset_id"] == "a1"
        assert body["transcription"]["pages"][1]["asset_id"] == "a2"
        assert "activated" in body["transcription"]["pages"][1]["uncertain_portions"]

        async def _fake_quota(**kwargs):
            raise LLMQuotaExhausted("Gemini API free-tier quota has been reached. Please retry later.")

        monkeypatch.setattr(client, "generate_multimodal", _fake_quota)
        q_res = tc.post(
            "/ai/v1/submissions/transcribe-images",
            headers={"X-Service-Token": secret},
            json={"submission_id": "sub-1", "pages": [{"asset_id": "a1", "page_number": 1, "image_base64": b64, "mime_type": "image/png"}]},
        )
        assert q_res.status_code == 429
        assert q_res.json()["error"]["code"] == "AI_QUOTA_EXHAUSTED"

    get_settings.cache_clear()
    get_llm_client.cache_clear()
