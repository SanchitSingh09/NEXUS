# NEXUS Match — RAG & Grounding Verification Report (Phase 4)

## Verifier Evaluation (120-Claim Grounding Set, Test Split `n=60`)
- **Selected Semantic Threshold (Dev):** `0.35`
- **Unsupported Precision:** 0.8571
- **Unsupported Recall:** 1.0
- **Unsupported F1:** 0.9231

| Claim Type | Total | Flagged Unsupported |
| :--- | ---: | ---: |
| `supported` | 30 | 5 |
| `invented_number` | 7 | 7 |
| `invented_method` | 8 | 8 |
| `over_generalisation` | 7 | 7 |
| `wrong_attribution` | 8 | 8 |

## End-to-End Pipeline Metrics (10 Seeded Test Problems)
- **Citation Validity:** 1.0
- **Verification Drop Rate:** 0.0
- **Match Coverage (>=1 verified claim):** 1.0

## Limitations
- Local Ollama LLM was not installed on this machine, so end-to-end generation stage timing used `FakeLLMClient` for deterministic JSON benchmarking; live Ollama latency will vary by model size.
- Grounding dataset (`n=120`) and retrieval gold labels are self-constructed from seeded fixtures.
