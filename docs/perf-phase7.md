# Phase 7 Learning Pipeline Performance Report

- **Dataset size:** 2400 pairs (200 problems)
- **Training time (LogReg + GBDT + Blend tuning):** 0.64 s on CPU
- **End-to-end eval time:** 4.81 s

| Model | Scoring Latency (30 candidates, ms) | Target |
| :--- | ---: | :--- |
| `baseline` | 0.005 | < 20 ms |
| `logreg` | 0.086 | < 20 ms |
| `gbdt` | 0.176 | < 20 ms |
| `blend` | 0.17 | < 20 ms |
