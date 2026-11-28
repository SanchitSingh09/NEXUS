# NEXUS Match — Labelling Guidelines (Phase 2)

## Dataset Composition
- `labelled_problems.jsonl`: **40 problems** (30 standard seeded field challenges + 10 `evaluation_set` edge-case problems).
- **Split:** 30 development/analysis items + **10 held-out items** (`split: "held_out"`), never used for prompt tuning.
- `second_labeller_15.jsonl`: 15-item independent second-annotator overlap for computing inter-annotator agreement (Cohen's $\kappa$) on `domain` and `urgency`.
- `robustness_cases.jsonl`: 25 adversarial and noisy inputs (10 prompt injections, 5 contradictions, 5 multi-problem, 5 noisy).

## Annotation Rules
1. **Primary Domain:** Choose the single domain where the core intervention lies (e.g., clinic solar power -> `renewable-energy` with secondary `healthcare-access`).
2. **Urgency:**
   - `low`: No near-term harm (e.g., long-term curriculum improvement, off-topic).
   - `medium`: Ongoing economic cost or service inconvenience.
   - `high`: Measurable harm to health, livelihood, or safety within months.
   - `critical`: Immediate threat to life or acute emergency (e.g., postpartum haemorrhage, landslide, toxic burning).
3. **SDGs:** Assign 1 to 3 most directly impacted UN SDGs.
4. **Required Skills:** Assign 3 to 5 canonical skills from the NEXUS `skills` table.
5. **Clarification & Scope:** `needs_clarification = true` when location, affected group, or core need is missing; `is_in_scope = false` for off-topic/non-societal submissions.
