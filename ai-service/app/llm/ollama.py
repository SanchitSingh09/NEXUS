import asyncio
import json
import random
import time
from typing import Any

import httpx

from app.llm.base import LLMClient, LLMMessage, LLMResult
from app.llm.errors import LLMBadOutput, LLMRateLimited, LLMTimeout, LLMUnavailable
from app.models.registry import registry


def estimate_tokens(text: str) -> int:
    tok = registry.attention_tokenizer
    if tok is not None:
        return len(tok(text, add_special_tokens=False, truncation=False)["input_ids"])
    return max(1, len(text) // 4)


class OllamaLLMClient(LLMClient):
    def __init__(
        self,
        base_url: str,
        model: str,
        max_concurrency: int = 2,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.model = model
        self._semaphore = asyncio.Semaphore(max_concurrency)

    async def health_check(self) -> tuple[bool, str | None]:
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                res = await client.get(f"{self.base_url}/api/tags")
                if res.status_code == 200:
                    return True, self.model
        except Exception:
            pass
        return False, self.model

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
        payload: dict[str, Any] = {
            "model": self.model,
            "messages": [m.model_dump() for m in messages],
            "stream": False,
            "options": {
                "temperature": temperature,
                "num_predict": max_tokens,
                **({"seed": seed} if seed is not None else {}),
                **({"stop": stop} if stop else {}),
            },
        }
        if json_schema is not None:
            payload["format"] = json_schema

        last_err: Exception | None = None
        async with self._semaphore:
            for attempt in range(3):  # initial + up to 2 retries
                started = time.perf_counter()
                try:
                    async with httpx.AsyncClient(timeout=timeout) as client:
                        res = await client.post(f"{self.base_url}/api/chat", json=payload)

                    if res.status_code == 429:
                        raise LLMRateLimited()
                    if 400 <= res.status_code < 500:
                        raise LLMBadOutput(f"Ollama rejected request ({res.status_code}): {res.text[:200]}")
                    if res.status_code >= 500:
                        raise LLMUnavailable(f"Ollama 5xx ({res.status_code})")

                    data = res.json()
                    text = data.get("message", {}).get("content", "")
                    latency_ms = int((time.perf_counter() - started) * 1000)

                    p_toks = data.get("prompt_eval_count")
                    c_toks = data.get("eval_count")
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
                        finish_reason=data.get("done_reason", "stop"),
                        raw_meta={"eval_duration": data.get("eval_duration")},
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
                    backoff = (0.5 * (2**attempt)) + random.uniform(0, 0.25)
                    await asyncio.sleep(backoff)

        assert last_err is not None
        raise last_err
