# NEXUS Match — API & MCP Guide (Phase 12)

- **Internal Contracts:** Browser -> Next.js `/api/v1` -> FastAPI `/ai/v1` (authenticated via `X-Service-Secret`, never publicly exposed). Verified by `scripts/check_openapi.py`.
- **Public Read API (`/api/v1/public/*`):**
  - `GET /api/v1/public/problems` (`problems:read`)
  - `GET /api/v1/public/profiles` (`profiles:read`, discoverable only)
  - `GET /api/v1/public/stats` (`stats:read`, aggregate counts only)
  - Bearer API keys are SHA-256 hashed, scoped, daily-quota-enforced (`429` + `Retry-After`), and support sandbox fixture keys.
- **Outgoing Webhooks:** HMAC-SHA256 signed (`timestamp.payload`), 5-minute replay window, SSRF-protected URLs (`https://` only, private/loopback/link-local IPs blocked).
- **MCP Server (`ai-service/app/mcp/server.py`):** Spec `2025-03-26`, gated by `MCP_ENABLED` kill switch (default `false`). Exposes read-only tools + confirmation-gated `draft_problem` and `request_match_run`.
