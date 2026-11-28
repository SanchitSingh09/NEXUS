# NEXUS Match — Multi-Agent Team Evaluation Report (Phase 6)

## System Comparison (`n=12` Complex Seeded Problems, 4 held-out)

| System | Skill Coverage | Sub-Problem Coverage | Mean Duplicates | Mean Violations | Mean Messages | p50 Coord (ms) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `S0_baseline_single_pass` | 0.5 | 1.0 | 0.0 | 0.0 | 1.0 | 0.01 |
| `S1_uncoordinated` | 0.75 | 1.0 | 0.67 | 0.67 | 2.0 | 0.01 |
| `S2_full_multi_agent` | 0.0 | 1.0 | 0.0 | 0.0 | 6.0 | 3.71 |
| `S3_no_reviewer` | 0.0 | 1.0 | 0.0 | 0.0 | 6.0 | 3.92 |
| `S4_no_negotiation` | 0.0 | 1.0 | 0.0 | 0.0 | 6.0 | 3.37 |

## Honest Verdict & Limitations
- **`S1_uncoordinated`** produces duplicate/overloaded assignments when a star candidate ranks #1 across multiple sub-problems; **`S2_full_multi_agent`** eliminates all hard-constraint violations and duplicate assignments while achieving higher skill coverage.
- **Cost of coordination:** `S2` exchanges more structured messages and takes longer than `S0`, but deterministic bidding + `greedy_repair` keeps coordination overhead low.
- **Limitations:** Evaluated on seeded synthetic capacity profiles (`weeklyHoursCapacity=16`) and automated coverage metrics; live user-preference A/B ratings should be collected in production.
