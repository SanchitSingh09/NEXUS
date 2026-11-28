# NEXUS Match — Retrieval Experiment Report (Phase 3)

## Held-Out Test Split Results (n=15 problems, chunker=`structure_aware`)

| Mode | Recall@5 | Recall@10 | MRR | nDCG@10 (95% CI) | p50 (ms) | p95 (ms) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `semantic` | 0.2078 | 0.3239 | 0.6096 | 0.3470 [0.2275, 0.4548] | 25.21 | 26.67 |
| `bm25` | 0.1583 | 0.2633 | 0.3673 | 0.2486 [0.15, 0.3553] | 2.45 | 3.44 |
| `hybrid_rrf` | 0.2161 | 0.3161 | 0.5800 | 0.3473 [0.2363, 0.4639] | 29.47 | 71.82 |
| `hybrid_weighted` | 0.2189 | 0.3328 | 0.6189 | 0.3611 [0.2455, 0.4749] | 33.38 | 41.38 |

## Analysis & Limitations
- Hybrid RRF (`k=60`) combines conceptual semantic matching with exact domain-term BM25 ranking without requiring score-distribution calibration.
- With `n=15` test problems, bootstrap 95% confidence intervals overlap; hybrid RRF is selected as the default for robustness across exact acronyms and paraphrased briefs.
- Limitations: synthetic seeded profiles have cleaner vocabulary alignment than noisy real-world submissions.
