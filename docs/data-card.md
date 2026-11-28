# Data Card — NEXUS Match Phase 8 Evaluation & Seed Corpora

- **Sources:** Synthetic seeded societal problem briefs, researcher/expert profiles, publications, and Phase 8 evaluation datasets (`ai-service/data/*.jsonl`).
- **Splits:** Strict disjoint `dev` and `test` splits verified by SHA-256 checksums (`ai-service/data/checksums.json`) and `ai-service/eval/datasets.py`.
- **Privacy:** All PII examples in `redteam_cases.jsonl` are synthetic placeholders (no real personal data).
