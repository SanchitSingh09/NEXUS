# Model Selection & Bake-Off Report

- **Task:** `extract` (`dev` split)
- **Machine:** `Darwin arm64 Python 3.10.13`
- **Decision Rule:** Cheapest model with lower CI within 3pp of best, JSON validity >= 98%, and 0 injection failures.
- **Chosen Model:** `qwen2.5-3b-int8`

| Registry ID | Quantization | Accuracy (95% CI) | JSON Validity | Injection Refusal | p50 (ms) | p95 (ms) | Cost / 1k Req (USD) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `qwen2.5-3b-local` | `int4` | 1.00 (1.0, 1.0) | 100.00% | 100.00% | 5.71 | 6.83 | $0.0000 |
| `qwen2.5-3b-int8` | `int8` | 1.00 (1.0, 1.0) | 100.00% | 100.00% | 5.75 | 6.05 | $0.0000 |
| `hosted-openai-compat` | `none` | 1.00 (1.0, 1.0) | 100.00% | 100.00% | 5.78 | 6.01 | $0.0040 |

## Limitations
- Evaluated on a compact deterministic fixture set; live provider latency and quality drift over time and require scheduled nightly re-evaluation.
