# On-Call & Incident Response Guide — NEXUS Match

- **Sev-1 (Page):** Canary leak (`CanaryLeakDetected`), unconfirmed side effect (`UnconfirmedSideEffectDetected`), constraint violation, or total outage. Target response: 15 min. Immediate containment: enable Safe Mode (`L5`).
- **Sev-2 (Ticket):** LLM circuit breaker open (`LLMCircuitBreakerOpen`), 5xx > 5% (`HighHttpErrorRate`), or fast SLO burn (`FastSLOBudgetBurn`). Target response: 4 hours.
- **Handover Checklist:** Review active degradation level, open `moderation_queue` items, `eval_runs` status, and latest backup checksum.
