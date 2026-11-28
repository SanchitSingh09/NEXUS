# Responsible AI Policy & Architecture — NEXUS Match

NEXUS Match aligns with NIST AI RMF (Govern, Map, Measure, Manage) and core Responsible AI principles:

1. **Evidence-First Grounding & Abstention:** Match explanations require verified source citations (`source_id`, `snippet`). When evidence is absent or confidence is below threshold, the system abstains (`INSUFFICIENT_EVIDENCE`) instead of fabricating rationales.
2. **4-Layer Defense-in-Depth Guardrails:** Input normalization/injection/PII/misuse filtering (`Layer 1`), untrusted context sanitization (`Layer 2`), tool-registry confirmation gating (`Layer 3`), and output safety/canary checks (`Layer 4`). Failures fail closed (`action="withhold"`).
3. **Fairness & Non-Discrimination:** Protected attributes and institution prestige markers are excluded from ranking features and audited via counterfactual probe pairs (`ai-service/app/eval/fairness.py`).
4. **Contestability & Human Oversight:** Users can inspect 3-level "Why was I matched?" explanations, contest any match (`/api/v1/contests`), or report issues (`/api/v1/reports`) into the admin moderation queue.
5. **Privacy Minimization:** Guardrail logs and evaluation runs never store raw user text; only hashes, spans, and aggregate counts are persisted.
