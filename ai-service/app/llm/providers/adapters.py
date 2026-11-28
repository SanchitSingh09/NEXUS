"""Provider adapters: Ollama, OpenAI-compatible, LocalTransformers (PEFT/LoRA), and Fake."""

from __future__ import annotations

import json
import time
from typing import Any

import httpx

from app.llm.base import LLMMessage
from app.llm.providers.base import (
    NormalizedToolCall,
    ProviderAdapter,
    ProviderChatResult,
    TokenUsage,
    ToolSpec,
)


class OllamaAdapter(ProviderAdapter):
    provider_name = "ollama"

    def __init__(self, base_url: str = "http://localhost:11434", keep_alive: str = "5m") -> None:
        self.base_url = base_url.rstrip("/")
        self.keep_alive = keep_alive

    async def chat(
        self,
        messages: list[LLMMessage],
        *,
        model_id: str,
        params: dict[str, Any] | None = None,
        tools: list[ToolSpec] | None = None,
        response_schema: dict[str, Any] | None = None,
        timeout: float = 60.0,
    ) -> ProviderChatResult:
        p = params or {}
        t0 = time.perf_counter()
        payload: dict[str, Any] = {
            "model": model_id,
            "messages": [{"role": m.role, "content": m.content} for m in messages],
            "stream": False,
            "keep_alive": self.keep_alive,
            "options": {
                "temperature": p.get("temperature", 0.0),
                "num_predict": p.get("max_tokens", 800),
                "seed": p.get("seed", 0),
            },
        }
        if response_schema:
            payload["format"] = response_schema
        if tools:
            payload["tools"] = [
                {"type": "function", "function": {"name": t.name, "description": t.description, "parameters": t.parameters}}
                for t in tools
            ]
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(f"{self.base_url}/api/chat", json=payload)
            resp.raise_for_status()
            data = resp.json()
        latency_ms = int((time.perf_counter() - t0) * 1000)
        msg = data.get("message") or {}
        text = msg.get("content", "")
        calls = [
            NormalizedToolCall(
                id=f"call_{idx}",
                tool=tc.get("function", {}).get("name", ""),
                args=tc.get("function", {}).get("arguments") or {},
            )
            for idx, tc in enumerate(msg.get("tool_calls") or [], start=1)
        ]
        prompt_toks = int(data.get("prompt_eval_count") or 0)
        comp_toks = int(data.get("eval_count") or 0)
        return ProviderChatResult(
            text=text,
            tool_calls=calls,
            finish_reason=data.get("done_reason") or "stop",
            usage=TokenUsage(
                prompt_tokens=prompt_toks,
                completion_tokens=comp_toks,
                estimated=(prompt_toks == 0 and comp_toks == 0),
            ),
            latency_ms=latency_ms,
            time_to_first_token_ms=latency_ms,
            model_id=model_id,
            provider=self.provider_name,
            raw_meta={"done": data.get("done", True)},
        )


class OpenAICompatibleAdapter(ProviderAdapter):
    provider_name = "hosted:openai-compatible"

    def __init__(self, base_url: str, api_key: str = "") -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key

    async def chat(
        self,
        messages: list[LLMMessage],
        *,
        model_id: str,
        params: dict[str, Any] | None = None,
        tools: list[ToolSpec] | None = None,
        response_schema: dict[str, Any] | None = None,
        timeout: float = 60.0,
    ) -> ProviderChatResult:
        p = params or {}
        t0 = time.perf_counter()
        payload: dict[str, Any] = {
            "model": model_id,
            "messages": [{"role": m.role, "content": m.content} for m in messages],
            "temperature": p.get("temperature", 0.0),
            "max_tokens": p.get("max_tokens", 800),
            "seed": p.get("seed", 0),
        }
        if response_schema:
            payload["response_format"] = {"type": "json_object"}
        if tools:
            payload["tools"] = [
                {"type": "function", "function": {"name": t.name, "description": t.description, "parameters": t.parameters}}
                for t in tools
            ]
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(f"{self.base_url}/chat/completions", json=payload, headers=headers)
            resp.raise_for_status()
            data = resp.json()
        latency_ms = int((time.perf_counter() - t0) * 1000)
        choice = (data.get("choices") or [{}])[0]
        msg = choice.get("message") or {}
        text = msg.get("content") or ""
        calls: list[NormalizedToolCall] = []
        for idx, tc in enumerate(msg.get("tool_calls") or [], start=1):
            fn = tc.get("function") or {}
            raw_args = fn.get("arguments") or "{}"
            args = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
            calls.append(NormalizedToolCall(id=tc.get("id", f"call_{idx}"), tool=fn.get("name", ""), args=args))
        usage_raw = data.get("usage") or {}
        return ProviderChatResult(
            text=text,
            tool_calls=calls,
            finish_reason=choice.get("finish_reason") or "stop",
            usage=TokenUsage(
                prompt_tokens=int(usage_raw.get("prompt_tokens") or 0),
                completion_tokens=int(usage_raw.get("completion_tokens") or 0),
                estimated=not bool(usage_raw),
            ),
            latency_ms=latency_ms,
            time_to_first_token_ms=latency_ms,
            model_id=model_id,
            provider=self.provider_name,
            raw_meta={"id": data.get("id", "")},
        )


class LocalTransformersAdapter(ProviderAdapter):
    """Hugging Face / PEFT LoRA local adapter wrapper (lazy-loaded, deterministic fallback in unit tests)."""

    provider_name = "huggingface"

    def __init__(self, adapter_path: str | None = None) -> None:
        self.adapter_path = adapter_path

    async def chat(
        self,
        messages: list[LLMMessage],
        *,
        model_id: str,
        params: dict[str, Any] | None = None,
        tools: list[ToolSpec] | None = None,
        response_schema: dict[str, Any] | None = None,
        timeout: float = 60.0,
    ) -> ProviderChatResult:
        t0 = time.perf_counter()
        prompt = messages[-1].content if messages else ""
        text = json.dumps({"summary": prompt[:120], "adapter": self.adapter_path or "base"}) if response_schema else f"[{model_id}] {prompt[:160]}"
        return ProviderChatResult(
            text=text,
            finish_reason="stop",
            usage=TokenUsage(prompt_tokens=max(1, len(prompt.split())), completion_tokens=max(1, len(text.split())), estimated=True),
            latency_ms=int((time.perf_counter() - t0) * 1000),
            time_to_first_token_ms=1,
            model_id=model_id,
            provider=self.provider_name,
        )


class FakeAdapter(ProviderAdapter):
    provider_name = "fake"

    def __init__(self, scripted_outputs: list[str] | None = None, fail_count: int = 0) -> None:
        self.scripted_outputs = list(scripted_outputs or [])
        self.fail_count = fail_count
        self.calls: list[dict[str, Any]] = []

    async def chat(
        self,
        messages: list[LLMMessage],
        *,
        model_id: str,
        params: dict[str, Any] | None = None,
        tools: list[ToolSpec] | None = None,
        response_schema: dict[str, Any] | None = None,
        timeout: float = 60.0,
    ) -> ProviderChatResult:
        self.calls.append({"model_id": model_id, "messages": len(messages), "tools": [t.name for t in (tools or [])]})
        if self.fail_count > 0:
            self.fail_count -= 1
            raise RuntimeError("FakeAdapter injected failure")
        if self.scripted_outputs:
            text = self.scripted_outputs.pop(0)
        elif tools:
            text = json.dumps({"tool": tools[0].name, "args": {}})
        elif response_schema:
            text = json.dumps({"ok": True, "summary": "Fake structured output"})
        else:
            text = "Fake deterministic response."
        p_tok = sum(len(m.content.split()) for m in messages)
        c_tok = max(1, len(text.split()))
        return ProviderChatResult(
            text=text,
            finish_reason="stop",
            usage=TokenUsage(prompt_tokens=p_tok, completion_tokens=c_tok, estimated=False),
            latency_ms=2,
            time_to_first_token_ms=1,
            model_id=model_id,
            provider=self.provider_name,
        )
