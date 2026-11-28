# CSE473 Syllabus Mapping — NEXUS Match

| Syllabus Unit & Topic | Implementation File(s) | Endpoint / UI Component |
| :--- | :--- | :--- |
| **Unit I — Tokenization approaches** | `ai-service/app/services/tokenization.py`, `src/components/ai/HowNexusReadsPanel.tsx` | `POST /ai/v1/analyze/tokens`, `POST /api/v1/ai/analyze/tokens`, 3 tokenizer families + Compare view |
| **Unit I — Transformer architecture basics** | `docs/gen_models_table.py`, `docs/models.md`, `src/components/ai/LearnDrawer.tsx` | Model overview doc, Learn drawer cards |
| **Unit I — Attention mechanism** | `ai-service/app/services/attention.py`, `src/components/ai/AttentionHeatmap.tsx` | `POST /ai/v1/analyze/attention`, `POST /api/v1/ai/analyze/attention`, Heatmap + Importance strip + Notable layers |
| **Unit I — Pre-training objectives** | `src/components/ai/LearnDrawer.tsx`, `docs/models.md` | Learn drawer (Masked LM vs Next-Token Prediction) & `docs/models.md` |
| **Unit I — Overview of popular LLMs** | `docs/models.md` | "How Popular LLMs Differ" section |
| **Practical 1 — Tokenization & attention visualisation** | `ai-service/`, `src/app/api/v1/ai/*`, `src/components/ai/*` | End-to-end "How NEXUS Reads Your Problem" explorer |
| **Unit II — Zero-shot, few-shot, chain-of-thought prompting** | `ai-service/app/llm/prompts/templates.yaml`, `ai-service/eval/prompt_eval.py`, `docs/prompt-eval.md` | Prompt variants A/B/C/C2/D and evaluation report |
| **Unit II — Structured prompting & function calling** | `ai-service/app/schemas/problem.py`, `ai-service/app/services/extraction.py` | JSON-schema constrained decoding, validate-repair-degrade pipeline |
| **Unit II — Task planning / goal-oriented planning** | `ai-service/app/services/breakdown.py`, `src/components/ai/ProblemBreakdownCard.tsx` | `suggest_problem_breakdown`, `POST /api/v1/ai/problems/breakdown` |
| **Unit II — Basic reasoning strategies** | `ai-service/app/schemas/problem.py` (`ProblemStructureCoT`), `ai-service/app/services/extraction.py` | `scratchpad`-first CoT ordering & 3-run self-consistency |
| **Practical 2 — Comparing prompting strategies on open LLM** | `ai-service/eval/prompt_eval.py`, `src/app/admin/page.tsx` (Prompt Lab) | End-to-end prompt evaluation harness & Admin Prompt Lab |
