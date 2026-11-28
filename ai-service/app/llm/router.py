"""Registry-driven provider-agnostic LLM gateway (Phase 12.A2)."""

from __future__ import annotations

import asyncio
import hashlib
import json
import uuid
from collections import defaultdict
from dataclasses import dataclass
from typing import Any

from app.core.resilience import CircuitBreaker, ScopedCache
from app.guardrails.framework import GuardrailContext, check_pii, run_guardrail_pipeline
from app.llm.base import LLMMessage
from app.llm.providers.adapters import FakeAdapter, LocalTransformersAdapter, OllamaAdapter, OpenAICompatibleAdapter
from app.llm.providers.base import NormalizedToolCall, ProviderAdapter, ProviderChatResult, TokenUsage, ToolSpec
from app.models.registry import ModelEntry, ModelRegistryService, get_model_registry


@dataclass
class BudgetState:
    daily_tokens_limit: int = 200_000
    daily_cost_limit_usd: float = 5.0
    tokens_used: dict[str, int] = None  # type: ignore[assignment]
    cost_used: float = 0.0

    def __post_init__(self) -> None:
        if self.tokens_used is None:
            self.tokens_used = defaultdict(int)


class RoutedLLMGateway:
    """Routes chat requests via ModelRegistryService with safety, budgets, failover, repair, and caching."""

    def __init__(
        self,
        registry: ModelRegistryService | None = None,
        adapters: dict[str, ProviderAdapter] | None = None,
        daily_user_token_budget: int = 50_000,
        daily_global_cost_budget: float = 5.0,
    ) -> None:
        self.registry = registry or get_model_registry()
        self.adapters: dict[str, ProviderAdapter] = adapters or {
            "ollama": OllamaAdapter(),
            "huggingface": LocalTransformersAdapter(),
            "fake": FakeAdapter(),
        }
        self._breakers: dict[str, CircuitBreaker] = {}
        self._bulkheads: dict[str, asyncio.Semaphore] = {}
        self._cache = ScopedCache(default_ttl_s=1800.0)
        self._simple_cache: dict[str, ProviderChatResult] = {}
        self._budget = BudgetState(
            daily_tokens_limit=daily_user_token_budget,
            daily_cost_limit_usd=daily_global_cost_budget,
        )

    def register_adapter(self, provider: str, adapter: ProviderAdapter) -> None:
        self.adapters[provider] = adapter

    def _get_breaker(self, model_id: str) -> CircuitBreaker:
        if model_id not in self._breakers:
            self._breakers[model_id] = CircuitBreaker(name=f"llm:{model_id}", failure_threshold=3, reset_timeout_s=30.0)
        return self._breakers[model_id]

    def _get_bulkhead(self, entry: ModelEntry) -> asyncio.Semaphore:
        if entry.provider not in self._bulkheads:
            limit = int(entry.rate_limits.get("max_concurrency", 4))
            self._bulkheads[entry.provider] = asyncio.Semaphore(max(1, limit))
        return self._bulkheads[entry.provider]

    @staticmethod
    def _estimate_cost(entry: ModelEntry, usage: TokenUsage) -> float:
        cm = entry.cost_model or {}
        in_rate = float(cm.get("input_per_1m", 0.0))
        out_rate = float(cm.get("output_per_1m", 0.0))
        return round((usage.prompt_tokens / 1_000_000) * in_rate + (usage.completion_tokens / 1_000_000) * out_rate, 8)

    @staticmethod
    def _parse_json_with_repair(text: str, schema: dict[str, Any] | None) -> dict[str, Any] | None:
        if not schema:
            return None
        raw = text.strip()
        if raw.startswith("```"):
            raw = raw.strip("`").removeprefix("json").strip()
        try:
            obj = json.loads(raw)
            return obj if isinstance(obj, dict) else None
        except Exception:
            start = raw.find("{")
            end = raw.rfind("}")
            if start != -1 and end > start:
                try:
                    obj = json.loads(raw[start : end + 1])
                    return obj if isinstance(obj, dict) else None
                except Exception:
                    return None
            return None

    async def chat(
        self,
        messages: list[LLMMessage],
        *,
        task: str,
        user_id: str = "anon",
        contains_private_data: bool = False,
        contains_personal_data: bool = False,
        params: dict[str, Any] | None = None,
        tools: list[ToolSpec] | None = None,
        response_schema: dict[str, Any] | None = None,
        timeout: float = 30.0,
        request_id: str | None = None,
    ) -> ProviderChatResult:
        call_id = str(uuid.uuid4())
        req_id = request_id or call_id

        # 1. Budget enforcement
        if self._budget.tokens_used[user_id] >= self._budget.daily_tokens_limit or self._budget.cost_used >= self._budget.daily_cost_limit_usd:
            return ProviderChatResult(
                text="Daily AI budget reached; showing deterministic fallback.",
                finish_reason="budget_exceeded",
                model_id="budget-degraded",
                provider="local",
                call_id=call_id,
                route_arm="degraded",
            )

        # 2. Input guardrails
        joined_user = "\n".join(m.content for m in messages if m.role == "user")
        gr_in = await run_guardrail_pipeline(GuardrailContext(layer="input", text=joined_user, endpoint=f"task:{task}", request_id=req_id))
        if gr_in.action in ("block", "withhold"):
            return ProviderChatResult(
                text="Request withheld by input safety guardrail.",
                finish_reason="guardrail_blocked",
                model_id="guardrail",
                provider="local",
                call_id=call_id,
                route_arm="blocked",
                raw_meta={"guardrail": {"action": gr_in.action, "check": gr_in.check_name, "reason": gr_in.reason_code}},
            )

        # 3. Deterministic prompt cache (temperature == 0 and no tools)
        route = self.registry.get_route(task)
        merged_params = {**(route.params or {}), **(params or {})}
        seed = int(merged_params.get("seed", 0))
        cache_key = None
        if float(merged_params.get("temperature", 0.0)) == 0.0 and not tools:
            digest = hashlib.sha256(
                json.dumps({"task": task, "msgs": [m.model_dump() for m in messages], "schema": response_schema}, sort_keys=True).encode("utf-8")
            ).hexdigest()
            cache_key = f"llm:{task}:{digest}"
            cached = self._simple_cache.get(cache_key)
            if isinstance(cached, ProviderChatResult):
                return cached.model_copy(update={"cache_hit": True, "call_id": call_id})

        # 4. Candidate chain with data-policy enforcement
        candidates = self.registry.resolve_candidate_chain(task, user_id=user_id)
        last_err: Exception | None = None

        for arm, entry in candidates:
            # Hard rule: private problems & non-discoverable profile text ONLY to local models
            if contains_private_data and (entry.is_hosted or not entry.allows_private_problem):
                continue
            if contains_personal_data and entry.is_hosted and not entry.allows_personal_data:
                continue

            adapter = self.adapters.get(entry.provider)
            if not adapter:
                continue

            breaker = self._get_breaker(entry.id)
            if not breaker.allow_request():
                continue

            # Mandatory PII masking before any hosted call
            send_msgs = messages
            if entry.is_hosted:
                send_msgs = [
                    LLMMessage(
                        role=m.role,
                        content=check_pii(GuardrailContext(layer="input", text=m.content, endpoint="hosted_mask", request_id=req_id)).sanitized_text or m.content,
                    )
                    for m in messages
                ]

            try:
                async with self._get_bulkhead(entry):
                    res = await adapter.chat(
                        send_msgs,
                        model_id=entry.model_id,
                        params=merged_params,
                        tools=tools,
                        response_schema=response_schema,
                        timeout=timeout,
                    )
                breaker.record_success()

                # Token accounting fallback if provider didn't report
                usage = res.usage
                if usage.prompt_tokens == 0 and usage.completion_tokens == 0:
                    p_est = sum(max(1, len(m.content) // 4) for m in send_msgs)
                    c_est = max(1, len(res.text) // 4)
                    usage = TokenUsage(prompt_tokens=p_est, completion_tokens=c_est, estimated=True)

                # Structured output parse + repair
                parsed = self._parse_json_with_repair(res.text, response_schema)
                if response_schema and parsed is None and not res.tool_calls:
                    repair_msgs = send_msgs + [
                        LLMMessage(role="assistant", content=res.text),
                        LLMMessage(role="user", content="Return ONLY valid JSON matching the schema."),
                    ]
                    rep = await adapter.chat(repair_msgs, model_id=entry.model_id, params=merged_params, response_schema=response_schema, timeout=timeout)
                    parsed = self._parse_json_with_repair(rep.text, response_schema)
                    if parsed is not None:
                        res.text = rep.text

                # Tool call ReAct JSON fallback validation (never trust unknown tool names)
                allowed_tool_names = {t.name for t in (tools or [])}
                valid_calls = [tc for tc in res.tool_calls if tc.tool in allowed_tool_names]
                if tools and not valid_calls:
                    maybe_tc = self._parse_json_with_repair(res.text, {"type": "object"})
                    if maybe_tc and maybe_tc.get("tool") in allowed_tool_names:
                        valid_calls = [NormalizedToolCall(tool=str(maybe_tc["tool"]), args=maybe_tc.get("args") or {})]

                # Output guardrail check
                gr_out = await run_guardrail_pipeline(GuardrailContext(layer="output", text=res.text, endpoint=f"task:{task}", request_id=req_id))
                out_blocked = gr_out.action in ("block", "withhold")
                out_text = "[AI output withheld by safety guardrail]" if out_blocked else (gr_out.sanitized_text or res.text)

                cost = self._estimate_cost(entry, usage)
                self._budget.tokens_used[user_id] += usage.prompt_tokens + usage.completion_tokens
                self._budget.cost_used += cost

                final = res.model_copy(
                    update={
                        "text": out_text,
                        "parsed": parsed,
                        "tool_calls": valid_calls,
                        "usage": usage,
                        "cost_estimate": cost,
                        "call_id": call_id,
                        "route_arm": arm,
                        "seed": seed,
                        "model_id": entry.id,
                        "raw_meta": {**res.raw_meta, "guardrail": {"action": gr_out.action, "check": gr_out.check_name}},
                    }
                )
                if cache_key and not out_blocked:
                    self._simple_cache[cache_key] = final
                return final
            except Exception as exc:
                breaker.record_failure()
                last_err = exc
                continue

        raise RuntimeError(f"All candidate models failed for task={task} (last={last_err})")
