from abc import ABC, abstractmethod
from typing import Any

from pydantic import BaseModel, Field


class LLMMessage(BaseModel):
    role: str  # "system" | "user" | "assistant"
    content: str


class LLMResult(BaseModel):
    text: str
    parsed: dict[str, Any] | None = None
    model: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    estimated_tokens: bool = False
    latency_ms: int = 0
    finish_reason: str = "stop"
    raw_meta: dict[str, Any] = Field(default_factory=dict)


class LLMClient(ABC):
    @abstractmethod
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
        """Generate a completion from the configured LLM."""

    @abstractmethod
    async def health_check(self) -> tuple[bool, str | None]:
        """Return (is_reachable, model_name)."""
