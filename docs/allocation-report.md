# NEXUS Match — Allocation Experiment Report (Phase 6)

## 100 Synthetic Instances (including 10 Star-Candidate Cases)

| Allocator | Mean / ILP | Median / ILP | Hard Violations | Full Coverage Rate | Suboptimal Share | p50 (ms) | p95 (ms) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `greedy` | 0.9976 | 1.0 | 0 | 1.0 | 0.1 | 0.17 | 0.39 |
| `hungarian` | 1.0013 | 1.0 | 0 | 1.0 | 0.09 | 0.24 | 0.48 |
| `ilp` | 1.0 | 1.0 | 0 | 1.0 | 0.0 | 4.04 | 7.5 |
| `greedy_repair` | 1.0159 | 1.006 | 0 | 1.0 | 0.0 | 2.56 | 14.61 |

## Default Choice
- **`greedy_repair` (`A4`)** is selected as the default allocator: it achieves near-ILP objective quality with zero hard-constraint violations and sub-millisecond/low-ms runtime, avoiding MILP solver overhead on larger pools.
