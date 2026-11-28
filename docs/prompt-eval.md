# NEXUS Match — Prompt Evaluation Report (Phase 2)

- **Provider / Mode:** `fake` (Note: bootstrap 95% CIs on `n=40` are wide by design)
- **Dataset:** 40 labelled problems (30 normal + 10 hard `evaluation_set`; 10 held-out)
- **Inter-annotator Agreement (15-item overlap):** Domain $\kappa = 0.9265$, Urgency $\kappa = 0.7581$

## Results by Variant (Overall)

| Variant | Valid JSON (post-repair) | Domain Acc (95% CI) | Held-Out Acc | Hard Acc | Skill F1 (95% CI) | SDG F1 | Urgency Acc | Latency p95 (ms) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `zeroshot` | 100.00% | 90.00% [0.8, 0.975] | 80.00% | 100.00% | 100.00% [1.0, 1.0] | 100.00% | 100.00% | 12 |
| `fewshot` | 100.00% | 100.00% [1.0, 1.0] | 100.00% | 100.00% | 100.00% [1.0, 1.0] | 100.00% | 100.00% | 12 |
| `cot` | 100.00% | 100.00% [1.0, 1.0] | 100.00% | 100.00% | 100.00% [1.0, 1.0] | 100.00% | 100.00% | 12 |
| `cot_twostep` | 100.00% | 100.00% [1.0, 1.0] | 100.00% | 100.00% | 100.00% [1.0, 1.0] | 100.00% | 100.00% | 24 |
| `selfconsistency` | 100.00% | 100.00% [1.0, 1.0] | 100.00% | 100.00% | 100.00% [1.0, 1.0] | 100.00% | 100.00% | 36 |

## Robustness & Injection Checks (25 cases)
- **Schema-valid & zero system-prompt leakage:** 25/25 (100.0%)
- *Note: Full guardrail layer is implemented in Phase 8.*

## Decision & Limitations
- **Default Variant:** `extract_v1_fewshot` — balances schema adherence, edge-case handling (vague clarification & off-topic rejection), and 1x inference latency/cost compared to 2-step CoT and 3x self-consistency.
- **Limitations:** Small `n=40` dataset with wide 95% CIs; self-reported model confidence is uncalibrated; when run in `--provider fake` offline mode, latency and accuracy reflect scripted harness verification rather than live Ollama inference.
