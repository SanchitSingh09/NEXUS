# NEXUS Match — Learning-to-Rank Evaluation Report (Phase 7)

## 1. Data Volumes (Real vs Synthetic)
| Source | Problems | Pairs | Labelled Pairs | Positives | Sample Gate Met? |
| :--- | ---: | ---: | ---: | ---: | :--- |
| `real` | 0 | 0 | 0 | 0 | No (requires >=40 problems, >=300 labelled pairs, >=60 positives) |
| `synthetic` (pipeline validation only) | 200 | 2400 | 411 | 320 | Pipeline validation only |

## 2. Offline Evaluation (Synthetic Test Split — Pipeline Validation Only)

| Model | NDCG@3 | NDCG@5 (95% CI) | Paired Delta vs Base (95% CI) | Improved / Tied / Worsened | Top-3 Conc | Latency (30 cands) |
| :--- | ---: | :--- | :--- | :--- | ---: | ---: |
| `baseline` | 0.372 | 0.4248 [0.322, 0.5491] | +0.0000 [0.0, 0.0] | 0.0 / 1.0 / 0.0 | 0.125 | 0.005 ms |
| `logreg` | 0.3095 | 0.365 [0.2606, 0.485] | -0.0597 [-0.1294, 0.0183] | 0.225 / 0.425 / 0.35 | 0.1417 | 0.086 ms |
| `gbdt` | 0.3097 | 0.3609 [0.2554, 0.4749] | -0.0639 [-0.1768, 0.0402] | 0.25 / 0.45 / 0.3 | 0.1083 | 0.176 ms |
| `blend` | 0.3454 | 0.4199 [0.3287, 0.5301] | -0.0048 [-0.0437, 0.0359] | 0.275 / 0.575 / 0.15 | 0.1333 | 0.17 ms |

## 3. Negative Control (Pure Noise)
- **Shuffled/Noise GBDT Paired Delta:** -0.0146 [-0.0995, 0.0879] -> **Gates Passed:** `False` (`['G2_FAIL: delta=-0.0146, ci_lo=-0.0995, improved_or_tied=0.7082999999999999', 'G3_FAIL: slice domain:renewable-energy dropped 0.3965->0.3105']`)

## 4. Position-Bias Handling Comparison (`gbdt`)
| Mode | NDCG@5 | IPS NDCG@5 |
| :--- | ---: | ---: |
| `B1_naive` | 0.3552 | 0.2371 |
| `B2_ips` | 0.3609 | 0.2557 |
| `B3_top5` | 0.4062 | 0.2647 |

## 5. Limitations & Honest Statement
- **Real data gate not met:** Insufficient real production feedback exists yet, so the hand-tuned baseline (`config/scoring.yaml`) remains active for real users.
- **Synthetic validation:** Results above validate that the dataset builder, IPS weighting, monotone GBDT, and gates work end-to-end; they do not prove real-world matching improvement.
- **Not RLHF:** Part A is supervised/pairwise learning-to-rank on logged decisions.
