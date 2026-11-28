# Phase 4 Pipeline Performance Report

- **Workload:** 10 seeded test problems, top-5 matches each, CPU-only

| Stage | p50 (ms) | p95 (ms) |
| :--- | ---: | ---: |
| `retrieve` | 33.44 | 185.53 |
| `rerank` | 366.25 | 1743.77 |
| `package` | 0.13 | 0.26 |
| `generate` | 0.93 | 1.31 |
| `verify` | 0.74 | 23.03 |
| `total_per_problem` | 428.2 | 1988.4 |
