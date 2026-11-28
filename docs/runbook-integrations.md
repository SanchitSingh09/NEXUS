# NEXUS Match — Integration Risk Register & Runbook

## Top Risks & Controls
1. **Private Data Leakage to Hosted LLMs:** Hard policy check in `RoutedLLMGateway` (`contains_private_data` blocks `hosted:*`) + `check_pii` masking.
2. **SSRF via Outbound URLs / Webhooks:** `OutboundHttpClient` enforces `https://` + `ALLOWED_INTEGRATION_HOSTS`; `validateWebhookUrl` blocks private/loopback/link-local IPs.
3. **Poisoned Scholarly / Document Inputs:** Conservative entity resolution (never auto-merge on name alone); OCR text passes `check_prompt_injection` and requires user review.
4. **Precise Geolocation Exposure:** `sanitize_public_geo` coarsens to city/district and strips coordinates for `public-safety` / `healthcare-access` / private problems.
5. **Raw Prompts in Traces:** `TRACE_FULL=false` default verified by canary string test.

## Operations Runbook
- **Disable an integration immediately:** Set `MCP_ENABLED=false`, `BOT_ENABLED=false`, or `SCHOLARLY_LIVE=false`.
- **Switch a model route:** Update `ai-service/config/model_registry.yaml` (or admin API), run `python3 -m eval.model_bakeoff --task <task> --split dev`, and verify `python3 scripts/verify_model_registry.py`.
- **Handle a takedown request:** Run `propagate_deletion(entity_type, entity_id)` and verify `DeletionLedger`.
