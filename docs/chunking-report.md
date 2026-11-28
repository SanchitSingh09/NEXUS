# NEXUS Match — Chunking Experiment Report (Phase 3)

## Dev Split Results (n=15 problems, semantic-only)

| Chunker | Chunks | Avg Tokens | Build (ms) | Recall@5 | Recall@10 | MRR | nDCG@10 (95% CI) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `fixed_tokens({'window_tokens': 100, 'overlap_tokens': 0})` | 370 | 69.7 | 2881.2 | 0.3017 | 0.4733 | 0.7322 | 0.4990 [0.3793, 0.6189] |
| `fixed_tokens({'window_tokens': 200, 'overlap_tokens': 40})` | 250 | 102.2 | 251.1 | 0.2767 | 0.4650 | 0.7322 | 0.4957 [0.3749, 0.6138] |
| `fixed_tokens({'window_tokens': 300, 'overlap_tokens': 40})` | 250 | 102.2 | 303.0 | 0.2767 | 0.4650 | 0.7322 | 0.4957 [0.3749, 0.6138] |
| `sentence_window` | 706 | 49.0 | 6578.9 | 0.2878 | 0.4511 | 0.7722 | 0.4760 [0.3466, 0.608] |
| `structure_aware` | 323 | 83.6 | 700.0 | 0.2767 | 0.4567 | 0.7322 | 0.4903 [0.3675, 0.6127] |
| `whole_document` | 250 | 102.2 | 212.4 | 0.2767 | 0.4650 | 0.7322 | 0.4957 [0.3749, 0.6138] |

## Held-Out Test Split (n=15 problems): Winner vs Baseline

| Chunker | Recall@5 | Recall@10 | MRR | nDCG@10 (95% CI) |
| :--- | ---: | ---: | ---: | ---: |
| `structure_aware` (Winner) | 0.2439 | 0.3294 | 0.5667 | 0.3500 [0.2326, 0.4643] |
| `whole_document` (Baseline) | 0.2356 | 0.3461 | 0.5667 | 0.3585 [0.2378, 0.4721] |

## Interpretation
- `structure_aware` preserves natural publication and project boundaries while adding contextual headers, avoiding mid-abstract splits.
- With `n=15` problems per split, 95% bootstrap CIs overlap across strategies; we adopt `structure_aware` for clean evidence snippets and interpretability.
