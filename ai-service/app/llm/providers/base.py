"""Provider-agnostic chat contract for Phase 12."""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from typing import Any

from pydantic import BaseModel, Field

from app.llm.base import LLMMessage


class ToolSpec(BaseModel):
    name: str
    description: str
    parameters: dict[str, Any] = Field(default_factory=dict)


class NormalizedToolCall(BaseModel):
    id: str = "call_1"
    tool: str
    args: dict[str, Any] = Field(default_factory=dict)


class TokenUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    estimated: bool = False


class LLMEvent(BaseModel):
    type: str  # token | tool_call_delta | usage | done | error
    delta: str = ""
    tool_call: NormalizedToolCall | None = None
    usage: TokenUsage | None = None
    error: str | None = None


class ProviderChatResult(BaseModel):
    text: str
    parsed: dict[str, Any] | None = None
    tool_calls: list[NormalizedToolCall] = Field(default_factory=list)
    finish_reason: str = "stop"
    usage: TokenUsage = Field(default_factory=TokenUsage)
    latency_ms: int = 0
    time_to_first_token_ms: int = 0
    model_id: str
    provider: str
    raw_meta: dict[str, Any] = Field(default_factory=dict)
    cost_estimate: float = 0.0
    call_id: str = ""
    route_arm: str = "primary"
    cache_hit: bool = False
    seed: int | None = 0


class ProviderAdapter(ABC):
    provider_name: str = "base"

    @abstractmethod
    async def chat(
        self,
        messages: list[LLMMessage],
        *,
        model_id: str,
        params: dict[str, Any] | None = None,
        tools: list[ToolSpec] | None = None,
        response_schema: dict[str, Any] | None = None,
        timeout: float = 60.0,
    ) -> ProviderChatResult: ...

    async def stream_chat(
        self,
        messages: list[LLMMessage],
        *,
        model_id: str,
        params: dict[str, Any] | None = None,
        tools: list[ToolSpec] | None = None,
        response_schema: dict[str, Any] | None = None,
        timeout: float = 60.0,
    ) -> AsyncIterator[LLMEvent]:
        res = await self.chat(
            messages,
            model_id=model_id,
            params=params,
            tools=tools,
            response_schema=response_schema,
            timeout=timeout,
        )
        for tok in res.text.split(" "):
            yield LLMEvent(type="token", delta=tok + " ")
        yield LLMEvent(type="usage", usage=res.usage)
        yield LLMEvent(type="done")
