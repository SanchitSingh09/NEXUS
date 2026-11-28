"""D10 LLM Observability & GenAI Tracing (OpenTelemetry-compatible attributes, TRACE_FULL=false by default)."""

from __future__ import annotations

import os
from typing import Any

from app.guardrails.framework import GuardrailContext, check_pii


def build_llm_span_attributes(
    *,
    task: str,
    model_id: str,
    provider: str,
    prompt_version: str,
    tokens_in: int,
    tokens_out: int,
    cost_estimate: float,
    latency_ms: int,
    route_arm: str,
    cache_hit: bool,
    prompt_text: str | None = None,
) -> dict[str, Any]:
    trace_full = os.getenv("TRACE_FULL", "false").lower() == "true"
    attrs: dict[str, Any] = {
        "gen_ai.system": provider,
        "gen_ai.request.model": model_id,
        "gen_ai.usage.input_tokens": tokens_in,
        "gen_ai.usage.output_tokens": tokens_out,
        "nexus.task": task,
        "nexus.prompt_version": prompt_version,
        "nexus.cost_estimate_usd": cost_estimate,
        "nexus.latency_ms": latency_ms,
        "nexus.route_arm": route_arm,
        "nexus.cache_hit": cache_hit,
    }
    if trace_full and prompt_text:
        masked = check_pii(GuardrailContext(layer="output", text=prompt_text, endpoint="trace", request_id="trace")).sanitized_text or prompt_text
        attrs["nexus.prompt_preview_masked"] = masked[:256]
    return attrs
