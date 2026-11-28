# Testing & Evaluation Strategy — NEXUS Match

1. **Unit & Integration Tests:** `pytest` in `ai-service/` and `labs/practical10_hallucination_and_guardrails/`, plus `vitest` (`npm test`) and `tsc`/`eslint`/`next build` in the Next.js app.
2. **Offline Evaluation Suites (A–G):** `python3 -m eval.run --suite all --split test` evaluates retrieval, extraction, groundedness/abstention, red-team ASR & benign FPR, tool safety, counterfactual fairness, and latency.
3. **Claims Verification:** `python3 docs/check_claims.py` verifies that generated reports (`docs/evaluation-report.md`, `docs/fairness-report.md`, `docs/perf-phase8.md`) match `ai-service/reports/eval_latest.json`.
