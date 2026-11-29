"""Tests for Google Gemini Developer API integration, security, and error handling."""

from __future__ import annotations

import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.llm.base import LLMMessage
from app.llm.errors import LLMAuthError, LLMNotConfigured, LLMQuotaExhausted, LLMTimeout
from app.llm.factory import get_llm_client
from app.llm.gemini import GeminiLLMClient
from app.main import app
from app.services.extraction import extract_structure


def test_gemini_client_factory_configuration(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.8-flash")
    monkeypatch.setenv("GEMINI_MAX_OUTPUT_TOKENS", "4096")
    monkeypatch.setenv("GEMINI_REQUEST_TIMEOUT_MS", "60000")
    monkeypatch.setenv("GEMINI_API_KEY", "REPLACE_WITH_YOUR_GEMINI_API_KEY")
    get_settings.cache_clear()
    get_llm_client.cache_clear()

    settings = get_settings()
    assert settings.is_gemini_configured is False
    client = get_llm_client()
    assert isinstance(client, GeminiLLMClient)
    assert client.model == "gemini-3.8-flash"
    assert client.max_output_tokens == 4096
    assert client.timeout_ms == 60000

    get_settings.cache_clear()
    get_llm_client.cache_clear()


def test_missing_or_placeholder_key_raises_not_configured_without_mock_fallback(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "REPLACE_WITH_YOUR_GEMINI_API_KEY")
    get_settings.cache_clear()
    get_llm_client.cache_clear()

    with pytest.raises(LLMNotConfigured):
        asyncio.run(
            extract_structure(
                "Rural communities lack affordable groundwater quality monitoring for fluoride and arsenic in handpumps.",
                variant="auto",
                use_cache=False,
            )
        )

    get_settings.cache_clear()
    get_llm_client.cache_clear()


def test_gemini_error_sanitization_never_leaks_api_key():
    fake_secret = "AIzaSyFAKE_TEST_SECRET_123456"
    client = GeminiLLMClient(api_key=fake_secret, model="gemini-3.8-flash")
    sanitized = client._sanitize_error(f"Request failed with key={fake_secret}")
    assert fake_secret not in sanitized
    assert "[REDACTED]" in sanitized


def test_gemini_structured_output_with_mocked_sdk_response(monkeypatch):
    """Verify GeminiLLMClient structured JSON parsing & token usage extraction."""
    client = GeminiLLMClient(api_key="test-key-value", model="gemini-3.8-flash")

    class _FakeUsage:
        prompt_token_count = 120
        candidates_token_count = 85

    class _FakeResponse:
        text = json.dumps({"ok": True, "domain": "sustainable-agriculture"})
        usage_metadata = _FakeUsage()

    class _FakeModels:
        def generate_content(self, **kwargs):
            return _FakeResponse()

    class _FakeClient:
        models = _FakeModels()

    monkeypatch.setattr(client, "_get_client", lambda: _FakeClient())
    res = asyncio.run(
        client.generate(
            [LLMMessage(role="user", content="Test")],
            json_schema={"type": "object", "properties": {"ok": {"type": "boolean"}}},
        )
    )
    assert res.model == "gemini-3.8-flash"
    assert res.prompt_tokens == 120
    assert res.completion_tokens == 85
    assert res.parsed == {"ok": True, "domain": "sustainable-agriculture"}


def test_gemini_diagnostics_endpoint_requires_auth_and_hides_secret(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "REPLACE_WITH_YOUR_GEMINI_API_KEY")
    get_settings.cache_clear()
    get_llm_client.cache_clear()

    with TestClient(app) as tc:
        unauth = tc.get("/ai/v1/health/gemini-diagnostics")
        assert unauth.status_code == 401

        secret = get_settings().SERVICE_SHARED_SECRET
        auth = tc.get("/ai/v1/health/gemini-diagnostics", headers={"X-Service-Token": secret})
        assert auth.status_code == 200
        body = auth.json()
        assert body["provider"] == "gemini"
        assert body["sdk"] == "google-genai"
        assert body["model_configured"] == get_settings().GEMINI_MODEL
        assert body["api_key_configured"] is False
        assert "REPLACE_WITH_YOUR_GEMINI_API_KEY" not in json.dumps(body)

    get_settings.cache_clear()
    get_llm_client.cache_clear()


def test_gemini_bounded_retry_on_503_and_no_retry_on_quota(monkeypatch):
    """Verify max 3 attempts on transient 503 and immediate fail (1 attempt) on 429 quota."""
    from google.genai import errors as genai_errors

    client = GeminiLLMClient(api_key="test-key-value", model="gemini-3.8-flash")
    calls = {"count": 0}

    class _503Models:
        def generate_content(self, **kwargs):
            calls["count"] += 1
            raise genai_errors.APIError(503, {"error": {"message": "high demand", "status": "UNAVAILABLE"}}, None)

    class _Fake503Client:
        models = _503Models()

    monkeypatch.setattr(client, "_get_client", lambda: _Fake503Client())
    with pytest.raises(Exception) as exc_info:
        asyncio.run(client.generate([LLMMessage(role="user", content="Hi")]))
    assert getattr(exc_info.value, "code", None) == "LLM_UNAVAILABLE"
    assert calls["count"] == 3

    calls["count"] = 0

    class _429Models:
        def generate_content(self, **kwargs):
            calls["count"] += 1
            raise genai_errors.APIError(429, {"error": {"message": "quota exceeded", "status": "RESOURCE_EXHAUSTED"}}, None)

    class _Fake429Client:
        models = _429Models()

    monkeypatch.setattr(client, "_get_client", lambda: _Fake429Client())
    with pytest.raises(LLMQuotaExhausted):
        asyncio.run(client.generate([LLMMessage(role="user", content="Hi")]))
    assert calls["count"] == 1
