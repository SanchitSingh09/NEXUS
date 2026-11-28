import json
from typing import Any, Callable

from app.llm.base import LLMClient, LLMMessage, LLMResult


class FakeLLMClient(LLMClient):
    """Deterministic scripted LLM client for unit tests and offline harness verification."""

    def __init__(
        self,
        responses: list[str] | None = None,
        handler: Callable[[list[LLMMessage], dict[str, Any] | None], str] | None = None,
        model: str = "fake-llm-v1",
    ) -> None:
        self._responses = list(responses or [])
        self._handler = handler
        self.model = model
        self.calls: list[dict[str, Any]] = []

    async def health_check(self) -> tuple[bool, str | None]:
        return True, self.model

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
        self.calls.append(
            {
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
                "json_schema": json_schema,
                "seed": seed,
            }
        )

        if self._handler is not None:
            text = self._handler(messages, json_schema)
        elif self._responses:
            text = self._responses.pop(0)
        else:
            text = "{}"

        parsed = None
        if json_schema is not None:
            try:
                parsed = json.loads(text)
            except json.JSONDecodeError:
                parsed = None

        prompt_toks = sum(max(1, len(m.content) // 4) for m in messages)
        comp_toks = max(1, len(text) // 4)

        return LLMResult(
            text=text,
            parsed=parsed,
            model=self.model,
            prompt_tokens=prompt_toks,
            completion_tokens=comp_toks,
            estimated_tokens=True,
            latency_ms=12,
            finish_reason="stop",
        )
