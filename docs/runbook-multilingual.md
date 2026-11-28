# Multilingual Operations Runbook — NEXUS Match

- **Translation Engine Outage:** `LocalGlossaryMTClient` or `/api/v1/translate` automatically degrades to returning the original source text with `fallback: true, low_confidence: true`.
- **Stale Translations:** Editing a source problem/profile marks `translations.status = 'stale'` so lazy/background re-translation regenerates fresh text.
- **Language Gate Failure:** If `run_multilingual.py` shows a language exceeds `tier_gates` tolerances, keep or demote it to `experimental` in `ai-service/config/languages.yaml`.
