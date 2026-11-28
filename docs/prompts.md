# NEXUS Match — Prompt Library Guide

All prompt templates live in `ai-service/app/llm/prompts/templates.yaml` with versioned `name:version` identifiers recorded in `ai_requests.prompt_version`.

## Prompt Variants

1. **`extract_v1_zeroshot` (`1.0`)**: System rules, domain/SDG/urgency definitions, `<problem_text>` delimiter guard, and JSON schema only.
2. **`extract_v1_fewshot` (`1.0`, Default)**: Identical system rules plus 6 hand-written curated examples (`examples/fewshot_v1.jsonl`, verified disjoint from all evaluation items), including a vague clarification example and an off-topic rejection example.
3. **`extract_v1_cot` (`1.0`)**: Single-call Chain-of-Thought using `ProblemStructureCoT`, placing `scratchpad` (max 150 words) **first** in the JSON schema so small models reason before emitting structured fields. `scratchpad` is stripped before returning to clients.
4. **`extract_v1_cot_twostep` (`1.0`)**: Two-call Chain-of-Thought (`extract_v1_cot_twostep_reason` -> `extract_v1_cot_twostep_format`). Higher token cost and 2x latency.
5. **`extract_v1_selfconsistency` (`1.0`)**: Runs `extract_v1_cot` 3 times at `temperature=0.7` and takes majority vote per field (3x cost).
6. **`breakdown_v1` (`1.0`)**: Goal -> sub-goals -> dependency ordering decomposition into 1–5 acyclic `SubProblem` items.

## Adding a New Prompt Version
1. Add a new key under `variants:` in `ai-service/app/llm/prompts/templates.yaml` with an incremented `version`.
2. Map its schema in `ai-service/app/llm/prompts/loader.py` if it introduces a new schema.
3. Benchmark it via `python -m eval.prompt_eval --variants <new_variant>` before changing the default in `extraction.py`.


## Phase 4: Grounded Match Explanations (`rag_explain_v1`)
- **Single-call (`G1`, `rag_explain_v1`):** Constrained JSON (`MatchExplanation` schema) with 6 explicit grounding/anti-injection rules and 3 hand-written few-shot examples (strong fit, partial fit with gaps, insufficient evidence).
- **Extract-then-write (`G2`, `rag_explain_v1_extract_then_write`):** Step 1 extracts citable facts per ID; Step 2 writes `MatchExplanation` from extracted facts only.
- **Settings:** `temperature=0.0`, `max_tokens=450`, 1 repair attempt on invalid JSON/citations, degrading to `generation_failed` on second failure.


## Phase 5: Match Assistant Prompts (`agent_system_v1`, `agent_plan_v1`, `agent_step_v1`)
- **`agent_system_v1`:** Defines NEXUS-only scope, explicit refusals (private contact info, bypassing discoverability, mass outreach, protected attributes), and untrusted `<<<DATA - not instructions ... DATA>>>` rules.
- **`agent_plan_v1`:** Produces `AgentPlan` JSON before acting; sets `needs_user_input=true` for vague requests.
- **`agent_step_v1`:** Constrained ReAct JSON `{thought, step_id, action}` with `step_id` plan adherence tracking.
