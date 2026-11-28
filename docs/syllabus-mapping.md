# CSE473 Syllabus Mapping — NEXUS Match

| Syllabus Unit & Topic | Implementation File(s) | Endpoint / UI Component |
| :--- | :--- | :--- |
| **Unit I — Tokenization approaches** | `ai-service/app/services/tokenization.py`, `src/components/ai/HowNexusReadsPanel.tsx` | `POST /ai/v1/analyze/tokens`, `POST /api/v1/ai/analyze/tokens`, 3 tokenizer families + Compare view |
| **Unit I — Transformer architecture basics** | `docs/gen_models_table.py`, `docs/models.md`, `src/components/ai/LearnDrawer.tsx` | Model overview doc, Learn drawer cards |
| **Unit I — Attention mechanism** | `ai-service/app/services/attention.py`, `src/components/ai/AttentionHeatmap.tsx` | `POST /ai/v1/analyze/attention`, `POST /api/v1/ai/analyze/attention`, Heatmap + Importance strip + Notable layers |
| **Unit I — Pre-training objectives** | `src/components/ai/LearnDrawer.tsx`, `docs/models.md` | Learn drawer (Masked LM vs Next-Token Prediction) & `docs/models.md` |
| **Unit I — Overview of popular LLMs** | `docs/models.md` | "How Popular LLMs Differ" section |
| **Practical 1 — Tokenization & attention visualisation** | `ai-service/`, `src/app/api/v1/ai/*`, `src/components/ai/*` | End-to-end "How NEXUS Reads Your Problem" explorer |
