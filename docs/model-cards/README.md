# Model Cards — NEXUS Match

| Component | Model / Artifact | Intended Use | Limitations |
|---|---|---|---|
| Embeddings | `BAAI/bge-small-en-v1.5` (with hash fallback) | Semantic similarity for societal problem-to-researcher retrieval | English-centric; domain jargon may require lexical hybrid boost |
| Reranker | `cross-encoder/ms-marco-MiniLM-L-6-v2` | Re-scoring top-K retrieved candidates | Short context window (512 tokens) |
| NLI Verifier | `cross-encoder/nli-deberta-v3-small` + deterministic overlap | Claim-level groundedness verification | Sensitive to negation phrasing; paired with deterministic checks |
| Guardrails | `ai-service/config/guardrails.yaml` (`v1.0`) | 4-layer prompt-injection, PII, misuse, and canary filtering | Regex/heuristic rules may miss novel multi-turn obfuscations |
