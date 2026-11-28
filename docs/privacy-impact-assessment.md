# Privacy Impact Assessment (PIA) — NEXUS Match

1. **Data Collected:** User account metadata, problem descriptions, researcher/expert public bios/publications, match feedback, and moderation reports.
2. **PII Controls:** Layer-1 guardrails mask emails and phone numbers (`[EMAIL_REDACTED]`, `[PHONE_REDACTED]`) before downstream AI processing.
3. **Log Hygiene:** `guardrail_events` and `eval_runs` store only SHA-256 hashes, reason codes, and aggregate metrics—never raw user prompts or adversarial payloads.
4. **Retention & Access:** Admin moderation and safety telemetry are role-gated (`requireRole(session, ["admin"])`) and CSRF-protected.
