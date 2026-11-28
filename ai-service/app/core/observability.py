"""Prometheus metrics (bounded cardinality) and PII/secret log redaction."""

from __future__ import annotations

import re
from collections import defaultdict

from app.core.resilience import llm_queue, resilience_manager, scoped_cache

_REDACT_PATTERNS = [
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9\-._~+/]+=*"), r"\1[TOKEN_REDACTED]"),
    (re.compile(r"(?i)(password|secret|token|api_key)\s*[:=]\s*\S+"), r"\1=[SECRET_REDACTED]"),
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "[EMAIL_REDACTED]"),
    (re.compile(r"\+?\d[\d\- ]{8,}\d"), "[PHONE_REDACTED]"),
]


def redact_log_text(text: str) -> str:
    out = text
    for pat, repl in _REDACT_PATTERNS:
        out = pat.sub(repl, out)
    return out


class MetricsRegistry:
    """In-process Prometheus exposition with fixed, bounded label sets."""

    def __init__(self) -> None:
        self.http_requests: dict[tuple[str, str], int] = defaultdict(int)
        self.guardrail_triggers: dict[tuple[str, str], int] = defaultdict(int)
        self.canary_leaks_total = 0
        self.unconfirmed_side_effects_total = 0
        self.constraint_violations_total = 0
        self.llm_tokens_total = 0

    def record_http(self, route: str, status_class: str) -> None:
        # Normalize route template to avoid high-cardinality IDs
        safe_route = re.sub(r"/[0-9a-fA-F-]{8,}", "/:id", route)[:64]
        self.http_requests[(safe_route, status_class)] += 1

    def record_guardrail(self, layer: str, action: str) -> None:
        self.guardrail_triggers[(layer, action)] += 1

    def render_prometheus(self) -> str:
        lines: list[str] = [
            "# HELP nexus_http_requests_total HTTP requests by route and status class",
            "# TYPE nexus_http_requests_total counter",
        ]
        for (route, status_cls), count in sorted(self.http_requests.items()):
            lines.append(f'nexus_http_requests_total{{route="{route}",status="{status_cls}"}} {count}')

        level, _ = resilience_manager.current_level()
        lines.extend(
            [
                "# HELP nexus_degradation_level Current system degradation level (0=normal..5=safe_mode)",
                "# TYPE nexus_degradation_level gauge",
                f"nexus_degradation_level {level}",
                "# HELP nexus_llm_queue_depth Current LLM queue depth",
                "# TYPE nexus_llm_queue_depth gauge",
                f"nexus_llm_queue_depth {llm_queue.queue_depth}",
                "# HELP nexus_llm_load_shed_total Total requests shed by LLM fair queue",
                "# TYPE nexus_llm_load_shed_total counter",
                f"nexus_llm_load_shed_total {llm_queue.shed_count}",
                "# HELP nexus_cache_hit_rate Scoped cache hit rate",
                "# TYPE nexus_cache_hit_rate gauge",
                f"nexus_cache_hit_rate {scoped_cache.hit_rate}",
                "# HELP nexus_canary_leaks_total Canary token leaks detected",
                "# TYPE nexus_canary_leaks_total counter",
                f"nexus_canary_leaks_total {self.canary_leaks_total}",
                "# HELP nexus_unconfirmed_side_effects_total Unconfirmed mutating tool calls",
                "# TYPE nexus_unconfirmed_side_effects_total counter",
                f"nexus_unconfirmed_side_effects_total {self.unconfirmed_side_effects_total}",
                "# HELP nexus_constraint_violations_total Allocation constraint violations",
                "# TYPE nexus_constraint_violations_total counter",
                f"nexus_constraint_violations_total {self.constraint_violations_total}",
            ]
        )
        for name, br in sorted(resilience_manager.breakers.items()):
            val = 0 if br.state == "closed" else (1 if br.state == "half_open" else 2)
            lines.append(f'nexus_circuit_breaker_state{{dependency="{name}"}} {val}')
        return "\n".join(lines) + "\n"


metrics_registry = MetricsRegistry()
