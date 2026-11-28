import asyncio
import json
import random
import time
from typing import Any

import httpx

from app.llm.base import LLMClient, LLMMessage, LLMResult
from app.llm.errors import LLMBadOutput, LLMRateLimited, LLMTimeout, LLMUnavailable
from app.llm.ollama import estimate_tokens


class HostedLLMClient(LLMClient):
    """Optional OpenAI-compatible adapter, activated only when LLM_PROVIDER=hosted and LLM_API_KEY is set."""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        model: str,
        max_concurrency: int = 2,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model = model
        self._semaphore = asyncio.Semaphore(max_concurrency)

    async def health_check(self) -> tuple[bool, str | None]:
        return bool(self.api_key), self.model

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
        if not self.api_key:
            raise LLMUnavailable("Hosted LLM API key is not configured")

        payload: dict[str, Any] = {
            "model": self.model,
            "messages": [m.model_dump() for m in messages],
            "temperature": temperature,
            "max_tokens": max_tokens,
            **({"seed": seed} if seed is not None else {}),
            **({"stop": stop} if stop else {}),
        }
        if json_schema is not None:
            payload["response_format"] = {"type": "json_object"}

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

        last_err: Exception | None = None
        async with self._semaphore:
            for attempt in range(3):
                started = time.perf_counter()
                try:
                    async with httpx.AsyncClient(timeout=timeout) as client:
                        res = await client.post(
                            f"{self.base_url}/chat/completions",
                            headers=headers,
                            json=payload,
                        )

                    if res.status_code == 429:
                        raise LLMRateLimited()
                    if 400 <= res.status_code < 500:
                        raise LLMBadOutput(f"Hosted API 4xx ({res.status_code}): {res.text[:200]}")
                    if res.status_code >= 500:
                        raise LLMUnavailable(f"Hosted API 5xx ({res.status_code})")

                    data = res.json()
                    choice = data["choices"][0]
                    text = choice["message"]["content"]
                    usage = data.get("usage", {})
                    latency_ms = int((time.perf_counter() - started) * 1000)

                    p_toks = usage.get("prompt_tokens")
                    c_toks = usage.get("completion_tokens")
                    estimated = False
                    if p_toks is None or c_toks is None:
                        estimated = True
                        p_toks = sum(estimate_tokens(m.content) for m in messages)
                        c_toks = estimate_tokens(text)

                    parsed = None
                    if json_schema is not None and text.strip():
                        try:
                            parsed = json.loads(text)
                        except json.JSONDecodeError:
                            parsed = None

                    return LLMResult(
                        text=text,
                        parsed=parsed,
                        model=self.model,
                        prompt_tokens=int(p_toks),
                        completion_tokens=int(c_toks),
                        estimated_tokens=estimated,
                        latency_ms=latency_ms,
                        finish_reason=choice.get("finish_reason", "stop"),
                        raw_meta={"id": data.get("id")},
                    )
                except (httpx.TimeoutException, asyncio.TimeoutError) as exc:
                    last_err = LLMTimeout(str(exc))
                except httpx.ConnectError as exc:
                    last_err = LLMUnavailable(str(exc))
                except (LLMBadOutput, LLMRateLimited):
                    raise
                except LLMUnavailable as exc:
                    last_err = exc

                if attempt < 2:
                    await asyncio.sleep((0.5 * (2**attempt)) + random.uniform(0, 0.25))

        assert last_err is not None
        raise last_err
