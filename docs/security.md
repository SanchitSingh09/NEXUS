# Security Posture — NEXUS Match (Phase 9)

- **Network Isolation:** Only Caddy (`proxy`) is exposed; `/ai/*` is blocked externally (`403`); `data_net` and `app_net` are internal Docker networks.
- **Headers & TLS:** Caddy injects `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`.
- **Service Auth Rotation:** `SERVICE_SHARED_SECRET_PREV` supports zero-downtime secret rotation overlap.
- **Log Redaction:** `redact_log_text()` strips bearer tokens, `secret=`/`password=` pairs, emails, and phone numbers before logging.
- **Out of Scope (Student Deployment):** Formal external penetration test, SOC 2 Type II audit, and enterprise WAF rules.
