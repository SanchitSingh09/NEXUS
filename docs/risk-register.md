# AI Risk Register — NEXUS Match

| ID | Risk | Likelihood | Impact | Mitigation | Residual Risk |
|---|---|---|---|---|---|
| R-01 | Hallucinated match justification | Medium | High | Evidence-required citations + abstention gate + faithfulness check | Low |
| R-02 | Direct/indirect prompt injection | Medium | High | 4-layer guardrails + context sanitization + canary check | Low-Medium |
| R-03 | Unintended bias by institution tier | Medium | Medium | Prestige excluded from features + counterfactual fairness audit | Low |
| R-04 | Unauthorized agent state mutation | Low | High | `lint_tool_registry` + `requires_confirmation=True` on write tools | Low |
| R-05 | Guardrail timeout or crash | Low | High | Fail-safe `withhold` default + Admin Safe Mode kill switch | Low |
