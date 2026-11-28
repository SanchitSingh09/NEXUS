# NEXUS Match — Reranking Experiment Report (Phase 4)

## Dev Split Selection (`n=15`)

| Reranker | nDCG@5 | nDCG@10 (95% CI) | MRR | Recall@5 | p50 Latency (ms) |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `R0_none` | 0.4843 | 0.5127 [0.3966, 0.6285] | 0.7222 | 0.3206 | 0.06 |
| `R1_ce_max` | 0.4903 | 0.4962 [0.3908, 0.6036] | 0.7078 | 0.3289 | 1225.97 |
| `R1_ce_max_plus_mean3` | 0.4652 | 0.5034 [0.408, 0.592] | 0.75 | 0.2928 | 1226.82 |

**Selected on Dev:** `R0_none`

## Held-Out Test Split (`n=15`)

| Reranker | nDCG@5 | nDCG@10 (95% CI) | MRR | Recall@5 | p50 Latency (ms) |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `R0_none` | 0.3374 | 0.3387 [0.2176, 0.4556] | 0.5744 | 0.1994 | 0.06 |
| `R1_ce_max_plus_mean3` | 0.335 | 0.3461 [0.2441, 0.46] | 0.5089 | 0.2333 | 1201.35 |

- **Top-1 Positional Stability (R0 vs R1):** 0.5333

## Examples Improved by Reranking

- `Gaon mein peene ka paani aur khet ki sinchai ki samasya`: R0=0.0 -> R1=0.4695 (delta=+0.4695)
- `Affordable Community Mesh Broadband for Off-Grid Mountain Sc`: R0=0.3794 -> R1=0.5645 (delta=+0.1851)
- `Post-Flood Debris and Emergency Medical Logistics in Island `: R0=0.3996 -> R1=0.5803 (delta=+0.1807)
- `Off-Grid Rural Maternity Clinic Lacking Clean Water and Reli`: R0=0.3088 -> R1=0.4784 (delta=+0.1696)
- `Diesel-Dependent Grain Milling and Clinic Outages in Off-Gri`: R0=0.488 -> R1=0.6508 (delta=+0.1628)

## Examples Degraded by Reranking

- `Hospital Biomedical Waste Segregation Failures in District F`: R0=0.7022 -> R1=0.339 (delta=-0.3632)
- `Best Crispy Samosa Pastry Folding Technique for Home Kitchen`: R0=0.5005 -> R1=0.2506 (delta=-0.2499)
- `Tuberculosis Diagnostic Delays in Remote Mining Communities`: R0=0.6479 -> R1=0.4425 (delta=-0.2054)
- `E-Rickshaw Battery Swapping & Traffic Bottlenecks at Transit`: R0=0.6369 -> R1=0.4462 (delta=-0.1907)
- `40% Non-Revenue Water Loss in Aging Municipal Distribution M`: R0=0.8089 -> R1=0.6592 (delta=-0.1497)
