# Observability Guide — NEXUS Match

- **Metrics:** Exposed at `GET /metrics` (`ai-service`) and `GET /api/v1/metrics` (`web`) in Prometheus exposition format with bounded label cardinality.
- **Dashboards:** Provisioned from `infra/grafana/dashboards/nexus-overview.json`.
- **Alert Rules:** Defined in `infra/alerts.yml` (`CanaryLeakDetected`, `UnconfirmedSideEffectDetected`, `ConstraintViolationDetected`, `LLMCircuitBreakerOpen`, `HighHttpErrorRate`, `FastSLOBudgetBurn`) and routed via `infra/alertmanager.yml`.
- **Tracing:** `X-Request-ID` and `X-Trace-ID` propagate across proxy -> web -> `ai-service`, exported via OTLP (`infra/otel-collector.yml`).
