"""Central Google Gemini Developer API client using the official google-genai SDK."""

from __future__ import annotations

import asyncio
import json
import random
import time
from typing import Any

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from app.core.logging import get_logger
from app.llm.base import LLMClient, LLMMessage, LLMResult
from app.llm.errors import (
    LLMAuthError,
    LLMBadOutput,
    LLMNotConfigured,
    LLMQuotaExhausted,
    LLMRateLimited,
    LLMTimeout,
    LLMUnavailable,
)

logger = get_logger("llm.gemini")

_PLACEHOLDER_KEY = "REPLACE_WITH_YOUR_GEMINI_API_KEY"


class GeminiLLMClient(LLMClient):
    """Single-turn, stateless Google Gemini Developer API client (server-side only)."""

    def __init__(
        self,
        *,
        api_key: str,
        model: str = "gemini-3.8-flash",
        max_output_tokens: int = 4096,
        timeout_ms: int = 60000,
        max_concurrency: int = 2,
    ) -> None:
        self.api_key = api_key.strip()
        self.model = model.strip() or "gemini-3.8-flash"
        self.max_output_tokens = max_output_tokens
        self.timeout_ms = timeout_ms
        self._sem = asyncio.Semaphore(max(1, max_concurrency))
        self._client: genai.Client | None = None

    def _is_configured(self) -> bool:
        return bool(self.api_key) and self.api_key != _PLACEHOLDER_KEY

    def _get_client(self) -> genai.Client:
        if not self._is_configured():
            raise LLMNotConfigured(
                "GEMINI_API_KEY is missing or still set to the placeholder value in ai-service/.env."
            )
        if self._client is None:
            self._client = genai.Client(
                api_key=self.api_key,
                http_options=types.HttpOptions(
                    timeout=self.timeout_ms,
                    retry_options=types.HttpRetryOptions(attempts=1),
                ),
            )
        return self._client

    def _sanitize_error(self, msg: str) -> str:
        if self.api_key and self.api_key in msg:
            return msg.replace(self.api_key, "[REDACTED]")
        return msg

    def _map_api_error(self, err: genai_errors.APIError) -> Exception:
        status = getattr(err, "code", None) or 0
        raw_msg = self._sanitize_error(str(err))
        lower = raw_msg.lower()

        if status in (401, 403) or "api key not valid" in lower or "permission_denied" in lower:
            return LLMAuthError("Gemini API key was rejected. Verify GEMINI_API_KEY in ai-service/.env.")
        if status == 404 or "not found" in lower or "unsupported" in lower:
            return LLMUnavailable(f"Configured Gemini model '{self.model}' is unavailable or unsupported.")
        if status == 429 or "resource_exhausted" in lower or "quota" in lower:
            if "quota" in lower or "resource_exhausted" in lower:
                return LLMQuotaExhausted(
                    "Gemini API free-tier quota has been reached. Please retry later."
                )
            return LLMRateLimited("Gemini API rate limit exceeded. Please wait and retry.")
        if status in (408, 504) or "deadline" in lower or "timeout" in lower:
            return LLMTimeout("Gemini API request timed out.")
        if status == 503 or "unavailable" in lower or "high demand" in lower:
            return LLMUnavailable(
                "The Gemini AI service is temporarily experiencing high demand. Your challenge description has been preserved — please retry shortly."
            )
        if status == 400:
            return LLMBadOutput(f"Gemini rejected the request parameters: {raw_msg[:200]}")
        return LLMUnavailable(f"Gemini service error (HTTP {status}): {raw_msg[:200]}")

    @staticmethod
    def _extract_retry_after_s(err: genai_errors.APIError) -> float | None:
        resp = getattr(err, "response", None)
        headers = getattr(resp, "headers", None) if resp is not None else None
        if not headers:
            return None
        val = headers.get("Retry-After") or headers.get("retry-after")
        if not val:
            return None
        try:
            return max(0.5, min(15.0, float(val)))
        except (TypeError, ValueError):
            return None

    async def generate(
        self,
        messages: list[LLMMessage],
        *,
        temperature: float = 0.0,
        max_tokens: int = 800,
        json_schema: dict[str, Any] | None = None,
        stop: list[str] | None = None,
        seed: int | None = None,
        timeout: float = 60.0,
    ) -> LLMResult:
        client = self._get_client()

        system_parts = [m.content for m in messages if m.role == "system"]
        user_parts = [m.content for m in messages if m.role != "system"]
        system_instruction = "\n\n".join(system_parts) if system_parts else None
        prompt_content = "\n\n".join(user_parts)

        effective_max_tokens = min(max(max_tokens, 512), self.max_output_tokens)
        config_kwargs: dict[str, Any] = {
            "temperature": temperature,
            "max_output_tokens": effective_max_tokens,
        }
        if system_instruction:
            config_kwargs["system_instruction"] = system_instruction
        if stop:
            config_kwargs["stop_sequences"] = stop
        if seed is not None:
            config_kwargs["seed"] = seed
        if json_schema is not None:
            config_kwargs["response_mime_type"] = "application/json"
            config_kwargs["response_json_schema"] = json_schema

        config = types.GenerateContentConfig(**config_kwargs)
        req_timeout_s = min(timeout, self.timeout_ms / 1000.0)

        t0 = time.perf_counter()
        last_exc: Exception | None = None
        max_attempts = 3

        async with self._sem:
            # Bounded retry (max 3 attempts): exponential backoff + jitter for transient 5xx/network only.
            # Never retries invalid API keys, malformed requests, or quota exhaustion.
            for attempt in range(max_attempts):
                http_status: int | None = None
                try:
                    response = await asyncio.wait_for(
                        asyncio.to_thread(
                            client.models.generate_content,
                            model=self.model,
                            contents=prompt_content,
                            config=config,
                        ),
                        timeout=req_timeout_s,
                    )
                    text = (response.text or "").strip()
                    if not text:
                        raise LLMBadOutput("Gemini returned an empty response.")

                    parsed: dict[str, Any] | None = None
                    if json_schema is not None:
                        try:
                            parsed = json.loads(text)
                        except json.JSONDecodeError:
                            parsed = None

                    usage = getattr(response, "usage_metadata", None)
                    prompt_toks = int(getattr(usage, "prompt_token_count", 0) or 0)
                    comp_toks = int(getattr(usage, "candidates_token_count", 0) or 0)
                    latency_ms = max(1, int((time.perf_counter() - t0) * 1000))

                    logger.info(
                        "gemini_inference_success",
                        model=self.model,
                        http_status=200,
                        latency_ms=latency_ms,
                        attempts=attempt + 1,
                        prompt_tokens=prompt_toks,
                        completion_tokens=comp_toks,
                    )

                    return LLMResult(
                        text=text,
                        parsed=parsed,
                        model=self.model,
                        prompt_tokens=prompt_toks,
                        completion_tokens=comp_toks,
                        estimated_tokens=(prompt_toks == 0),
                        latency_ms=latency_ms,
                        finish_reason="stop",
                        raw_meta={"provider": "gemini", "sdk": "google-genai", "attempts": attempt + 1},
                    )
                except asyncio.TimeoutError:
                    last_exc = LLMTimeout("Gemini API request timed out.")
                    logger.warning(
                        "gemini_inference_timeout",
                        model=self.model,
                        http_status=504,
                        latency_ms=int((time.perf_counter() - t0) * 1000),
                        attempt=attempt + 1,
                    )
                    if attempt < max_attempts - 1:
                        await asyncio.sleep(min(8.0, (1.0 * (2 ** attempt)) + random.uniform(0.1, 0.5)))
                        continue
                    break
                except genai_errors.APIError as api_err:
                    http_status = getattr(api_err, "code", None)
                    mapped = self._map_api_error(api_err)
                    logger.warning(
                        "gemini_api_error",
                        model=self.model,
                        http_status=http_status,
                        error_code=getattr(mapped, "code", "UNKNOWN"),
                        latency_ms=int((time.perf_counter() - t0) * 1000),
                        attempt=attempt + 1,
                    )
                    if isinstance(mapped, (LLMAuthError, LLMQuotaExhausted, LLMRateLimited, LLMBadOutput)):
                        raise mapped
                    last_exc = mapped
                    if attempt < max_attempts - 1:
                        retry_after = self._extract_retry_after_s(api_err)
                        delay = retry_after if retry_after is not None else min(10.0, (1.0 * (2 ** attempt)) + random.uniform(0.15, 0.6))
                        await asyncio.sleep(delay)
                        continue
                    raise mapped
                except LLMBadOutput:
                    raise
                except Exception as exc:
                    last_exc = LLMUnavailable(f"Gemini network error: {self._sanitize_error(str(exc))[:180]}")
                    logger.warning(
                        "gemini_network_error",
                        model=self.model,
                        latency_ms=int((time.perf_counter() - t0) * 1000),
                        attempt=attempt + 1,
                    )
                    if attempt < max_attempts - 1:
                        await asyncio.sleep(min(8.0, (1.0 * (2 ** attempt)) + random.uniform(0.15, 0.5)))
                        continue
                    raise last_exc

        if last_exc is not None:
            raise last_exc
        raise LLMUnavailable("Gemini inference failed.")

    async def generate_multimodal(
        self,
        *,
        system_instruction: str,
        user_prompt: str,
        image_parts: list[tuple[bytes, str]],
        temperature: float = 0.0,
        max_tokens: int = 2048,
        json_schema: dict[str, Any] | None = None,
        timeout: float = 60.0,
    ) -> LLMResult:
        """Single-turn, stateless multimodal generation with inline image Parts."""
        client = self._get_client()
        contents: list[Any] = [user_prompt]
        for idx, (img_bytes, mime_type) in enumerate(image_parts, start=1):
            contents.append(f"Page {idx}:")
            contents.append(types.Part.from_bytes(data=img_bytes, mime_type=mime_type))

        effective_max_tokens = min(max(max_tokens, 512), self.max_output_tokens)
        config_kwargs: dict[str, Any] = {
            "temperature": temperature,
            "max_output_tokens": effective_max_tokens,
            "system_instruction": system_instruction,
        }
        if json_schema is not None:
            config_kwargs["response_mime_type"] = "application/json"
            config_kwargs["response_json_schema"] = json_schema

        config = types.GenerateContentConfig(**config_kwargs)
        req_timeout_s = min(timeout, self.timeout_ms / 1000.0)
        t0 = time.perf_counter()
        last_exc: Exception | None = None
        max_attempts = 3

        async with self._sem:
            for attempt in range(max_attempts):
                try:
                    response = await asyncio.wait_for(
                        asyncio.to_thread(
                            client.models.generate_content,
                            model=self.model,
                            contents=contents,
                            config=config,
                        ),
                        timeout=req_timeout_s,
                    )
                    text = (response.text or "").strip()
                    if not text:
                        raise LLMBadOutput("Gemini returned an empty multimodal response.")

                    parsed: dict[str, Any] | None = None
                    if json_schema is not None:
                        try:
                            parsed = json.loads(text)
                        except json.JSONDecodeError:
                            parsed = None

                    usage = getattr(response, "usage_metadata", None)
                    prompt_toks = int(getattr(usage, "prompt_token_count", 0) or 0)
                    comp_toks = int(getattr(usage, "candidates_token_count", 0) or 0)
                    latency_ms = max(1, int((time.perf_counter() - t0) * 1000))

                    logger.info(
                        "gemini_multimodal_success",
                        model=self.model,
                        http_status=200,
                        pages=len(image_parts),
                        latency_ms=latency_ms,
                        attempts=attempt + 1,
                        prompt_tokens=prompt_toks,
                        completion_tokens=comp_toks,
                    )

                    return LLMResult(
                        text=text,
                        parsed=parsed,
                        model=self.model,
                        prompt_tokens=prompt_toks,
                        completion_tokens=comp_toks,
                        estimated_tokens=(prompt_toks == 0),
                        latency_ms=latency_ms,
                        finish_reason="stop",
                        raw_meta={"provider": "gemini", "sdk": "google-genai", "multimodal": True, "attempts": attempt + 1},
                    )
                except asyncio.TimeoutError:
                    last_exc = LLMTimeout("Gemini multimodal request timed out.")
                    if attempt < max_attempts - 1:
                        await asyncio.sleep(min(8.0, (1.0 * (2 ** attempt)) + random.uniform(0.1, 0.5)))
                        continue
                    break
                except genai_errors.APIError as api_err:
                    mapped = self._map_api_error(api_err)
                    if isinstance(mapped, (LLMAuthError, LLMQuotaExhausted, LLMRateLimited, LLMBadOutput)):
                        raise mapped
                    last_exc = mapped
                    if attempt < max_attempts - 1:
                        retry_after = self._extract_retry_after_s(api_err)
                        delay = retry_after if retry_after is not None else min(10.0, (1.0 * (2 ** attempt)) + random.uniform(0.15, 0.6))
                        await asyncio.sleep(delay)
                        continue
                    raise mapped
                except LLMBadOutput:
                    raise
                except Exception as exc:
                    last_exc = LLMUnavailable(f"Gemini multimodal network error: {self._sanitize_error(str(exc))[:180]}")
                    if attempt < max_attempts - 1:
                        await asyncio.sleep(min(8.0, (1.0 * (2 ** attempt)) + random.uniform(0.15, 0.5)))
                        continue
                    raise last_exc

        if last_exc is not None:
            raise last_exc
        raise LLMUnavailable("Gemini multimodal inference failed.")

    async def generate_audio(
        self,
        *,
        system_instruction: str,
        user_prompt: str,
        audio_bytes: bytes,
        mime_type: str,
        temperature: float = 0.0,
        max_tokens: int = 2048,
        json_schema: dict[str, Any] | None = None,
        timeout: float = 60.0,
    ) -> LLMResult:
        """Single-turn, stateless audio understanding/transcription with inline audio Part."""
        client = self._get_client()
        contents: list[Any] = [
            user_prompt,
            types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
        ]

        effective_max_tokens = min(max(max_tokens, 512), self.max_output_tokens)
        config_kwargs: dict[str, Any] = {
            "temperature": temperature,
            "max_output_tokens": effective_max_tokens,
            "system_instruction": system_instruction,
        }
        if json_schema is not None:
            config_kwargs["response_mime_type"] = "application/json"
            config_kwargs["response_json_schema"] = json_schema

        config = types.GenerateContentConfig(**config_kwargs)
        req_timeout_s = min(timeout, self.timeout_ms / 1000.0)
        t0 = time.perf_counter()
        last_exc: Exception | None = None
        max_attempts = 3

        async with self._sem:
            for attempt in range(max_attempts):
                try:
                    response = await asyncio.wait_for(
                        asyncio.to_thread(
                            client.models.generate_content,
                            model=self.model,
                            contents=contents,
                            config=config,
                        ),
                        timeout=req_timeout_s,
                    )
                    text = (response.text or "").strip()
                    if not text:
                        raise LLMBadOutput("Gemini returned an empty audio transcription response.")

                    parsed: dict[str, Any] | None = None
                    if json_schema is not None:
                        try:
                            parsed = json.loads(text)
                        except json.JSONDecodeError:
                            parsed = None

                    usage = getattr(response, "usage_metadata", None)
                    prompt_toks = int(getattr(usage, "prompt_token_count", 0) or 0)
                    comp_toks = int(getattr(usage, "candidates_token_count", 0) or 0)
                    latency_ms = max(1, int((time.perf_counter() - t0) * 1000))

                    logger.info(
                        "gemini_audio_success",
                        model=self.model,
                        http_status=200,
                        latency_ms=latency_ms,
                        attempts=attempt + 1,
                        prompt_tokens=prompt_toks,
                        completion_tokens=comp_toks,
                    )
                    return LLMResult(
                        text=text,
                        parsed=parsed,
                        model=self.model,
                        prompt_tokens=prompt_toks,
                        completion_tokens=comp_toks,
                        estimated_tokens=(prompt_toks == 0),
                        latency_ms=latency_ms,
                        finish_reason="stop",
                        raw_meta={"provider": "gemini", "sdk": "google-genai", "attempts": attempt + 1},
                    )
                except asyncio.TimeoutError:
                    last_exc = LLMTimeout("Gemini audio transcription timed out.")
                    if attempt < max_attempts - 1:
                        await asyncio.sleep(min(8.0, (1.0 * (2 ** attempt)) + random.uniform(0.15, 0.5)))
                        continue
                    break
                except genai_errors.APIError as api_err:
                    mapped = self._map_api_error(api_err)
                    if isinstance(mapped, (LLMAuthError, LLMQuotaExhausted, LLMRateLimited, LLMBadOutput)):
                        raise mapped
                    last_exc = mapped
                    if attempt < max_attempts - 1:
                        retry_after = self._extract_retry_after_s(api_err)
                        delay = retry_after if retry_after is not None else min(10.0, (1.0 * (2 ** attempt)) + random.uniform(0.15, 0.6))
                        await asyncio.sleep(delay)
                        continue
                    raise mapped
                except LLMBadOutput:
                    raise
                except Exception as exc:
                    last_exc = LLMUnavailable(f"Gemini audio network error: {self._sanitize_error(str(exc))[:180]}")
                    if attempt < max_attempts - 1:
                        await asyncio.sleep(min(8.0, (1.0 * (2 ** attempt)) + random.uniform(0.15, 0.5)))
                        continue
                    raise last_exc

        if last_exc is not None:
            raise last_exc
        raise LLMUnavailable("Gemini audio inference failed.")

    async def health_check(self) -> tuple[bool, str | None]:
        """Verify configuration & model metadata reachability (zero token cost)."""
        if not self._is_configured():
            return False, self.model
        try:
            client = self._get_client()
            info = await asyncio.wait_for(
                asyncio.to_thread(client.models.get, model=self.model),
                timeout=8.0,
            )
            return True, getattr(info, "name", self.model) or self.model
        except Exception as exc:
            logger.warning("gemini_health_check_failed", error=self._sanitize_error(str(exc))[:180])
            return False, self.model
