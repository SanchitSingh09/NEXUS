# Release Process — NEXUS Match

1. **Pull Request:** CI runs lint, type-check, unit/integration tests, claims checker (`docs/check_claims.py`), and Practical 10 tests.
2. **Merge to `main`:** Builds SHA-tagged images, generates SBOM, runs smoke checks, deploys to staging.
3. **AI Artifacts (Prompts, Models, Indexes, Guardrails):** Released via `python3 scripts/release_ai_artifact.py --kind <kind> --version <ver> --note "<summary>"`, gated by `check_claims.py`.
4. **Production Release:** Manual approval -> expand-phase DB migration -> deploy -> synthetic probe; automatic rollback on probe failure.
