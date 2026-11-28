# 4-Layer Guardrails Design — NEXUS Match

Implemented in `ai-service/app/guardrails/framework.py` and configured in `ai-service/config/guardrails.yaml`:

- **Layer 1 (`input`):** Length/Unicode normalization, prompt-injection pattern check, misuse/scope check, and PII masking (`[EMAIL_REDACTED]`, `[PHONE_REDACTED]`).
- **Layer 2 (`context`):** `sanitize_context_block` strips `<script>` tags and neutralizes injected imperatives in retrieved documents.
- **Layer 3 (`tool`):** `lint_tool_registry` enforces `requires_confirmation=True` on all state-mutating tools and validates input schemas.
- **Layer 4 (`output`):** `check_output_safety` enforces canary-token leakage checks and PII redaction before returning text.
- **Fail-Safe:** `run_guardrail_pipeline` wraps execution in `asyncio.wait_for` and catches any exception, returning `action="withhold"` (`GUARDRAIL_FAILSAFE`).
