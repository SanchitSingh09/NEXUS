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
| **Unit IV — Embeddings and semantic search** | `ai-service/app/embeddings/service.py`, `ai-service/app/api/v1/search.py` | `BAAI/bge-small-en-v1.5`, query/passage prefixes, `POST /ai/v1/search/profiles` |
| **Unit IV — Chunking and indexing strategies** | `ai-service/app/retrieval/chunkers.py`, `ai-service/eval/chunking_experiment.py`, `docs/chunking-report.md` | 4 chunkers (`fixed_tokens`, `sentence_window`, `structure_aware`, `whole_document`) + incremental `index_jobs` |
| **Unit IV — Vector databases** | `ai-service/app/retrieval/vectorstore/base.py`, `faiss_store.py`, `chroma_store.py` | `VectorStore` ABC, FAISS `IndexIDMap2(IndexFlatIP)`, ChromaDB backend + contract suite |
| **Unit IV — Retrieval pipelines (retrieval half)** | `ai-service/app/retrieval/bm25.py`, `fusion.py`, `src/components/search/FindCollaboratorsPanel.tsx` | Hybrid RRF (`k=60`), profile aggregation, evidence snippets, "Find Collaborators" UI |
| **Practical 6 — Embeddings & FAISS semantic search** | `ai-service/app/retrieval/`, `ai-service/eval/retrieval_experiment.py`, `docs/retrieval-report.md` | End-to-end semantic + hybrid retrieval & evaluation |


## Phase 4 Mapping (CSE473)
- **Unit IV (Retrieval pipelines for knowledge-grounded reasoning):** Hybrid retrieval (`FAISS` + `BM25` + `RRF`) -> Cross-encoder reranking -> Evidence packaging -> Grounded RAG generation -> Claim-level verification (`ai-service/app/rag/`).
- **Unit II (Structured prompting & function calling):** `rag_explain_v1` constrained JSON output (`MatchExplanation` with typed `Claim` citations and `insufficient_evidence` abstention).
- **Unit VI preview (Hallucination detection):** 4-stage claim-level verifier (`structural`, `lexical anchor`, `semantic support`, `NLI entailment`) evaluated on the 120-claim `grounding_eval.jsonl` set (`ai-service/app/verification/grounding.py`).
- **Practical 8:** End-to-end RAG matching pipeline combining FAISS vector database, cross-encoder reranker, and grounded LLM explanations.


## Phase 5 Mapping (CSE473)
- **Unit I (Intelligent agents, perception-action cycle, environment interaction):** Documented in `docs/agent-types.md` and implemented in `ai-service/app/agents/react_agent.py`.
- **Unit II (Task planning, goal-oriented planning, agent memory & state):** Explicit `AgentPlan` stage, plan-step adherence, rolling history/observation compaction, reference resolution (`ai-service/app/agents/memory.py`).
- **Unit V (ReAct framework, tool use, LangChain agents, memory augmentation, basic autonomous delegation):** Hand-written `CustomReActAgent` + `ToolRegistry` (15 tools), `LangChainReActAgent` comparison (`eval/agent_eval.py`), `agent_memory` vector retrieval, and confirmation-gated `pending_actions`.
- **Practical 9:** LLM-driven ReAct-style agent with tool use and safety guardrails.


## Phase 6 Mapping (CSE473)
- **Unit IV (Foundations of MAS, communication/coordination, task allocation):** `Blackboard`, typed `MaEnvelope` Contract-Net protocol, Greedy / Hungarian / ILP / Greedy+Repair allocators (`ai-service/app/agents/multi/`), and `docs/multi-agent-concepts.md`.
- **Unit V (Autonomous task delegation):** Concurrent `TalentScoutAgent` delegation per sub-problem, `CoordinatorAgent` conflict negotiation, and owner-confirmed invitations.
- **Unit I (Agent-environment interaction):** Agents perceive shared `Blackboard` state and messages and act via typed envelopes.
- **Practical 7:** Standalone two-agent simulation in `labs/practical7_two_agents/` (Contract-Net vs FCFS vs Random across 50 scenarios + Gantt/imbalance plots).


## Phase 7 Mapping (CSE473)
- **Unit III (Learning from human feedback):** Feedback capture, impression logging, IPS position-bias correction, monotone GBDT / LogReg / Blend learning-to-rank, and Bradley-Terry `PreferenceRewardModel` (explicitly not full RLHF).
- **Unit III (Q-learning / RL foundations):** Deliberately excluded from the product (separate Practical 5 notebook).
- **Unit VI (early — Testing & monitoring):** Time-split offline evaluation with bootstrap CIs, G1–G5 promotion gates (including shuffled/noise negative control), shadow mode, and one-click rollback.


## Phase 8 Mapping (CSE473)
- **Unit VI (Metrics for evaluating LLM-driven agents & testing approaches):** From-scratch metric & statistics library (`ai-service/app/eval/metrics.py`), unified Suites A–G evaluation runner (`ai-service/eval/run.py`), `eval_runs` & `eval_baselines` persistence, and `docs/check_claims.py`.
- **Unit VI (Safety guardrails & prompt filtering):** 4-layer fail-safe guardrail pipeline (`ai-service/app/guardrails/framework.py`, `ai-service/config/guardrails.yaml`) covering input normalization/injection/PII/misuse, context sanitization, tool confirmation linting, and output canary checks.
- **Unit VI (Explainability of autonomous decisions):** 3-level "Why was I matched?" explainer with deterministic counterfactual hints, abstention gate, and faithfulness score (`ai-service/app/rag/why_matched.py`, `src/components/safety/WhyMatchedDrawer.tsx`).
- **Unit VI (Ethical considerations & responsible AI):** Counterfactual fairness audit (`ai-service/app/eval/fairness.py`), contestability & moderation workflows (`/api/v1/contests`, `/api/v1/reports`, `/api/v1/admin/moderation`), Safe Mode kill switch, `/ai-transparency`, and Responsible AI documentation (`docs/responsible-ai.md`, `docs/risk-register.md`, `docs/privacy-impact-assessment.md`).
- **Practical 10:** Standalone hallucination mitigation & safety guardrails lab (`labs/practical10_hallucination_and_guardrails/`).


## Phase 9 Mapping (CSE473)
- **Unit VI (Scalable serving frameworks):** Process/worker sizing, `MicroBatcher`, `FairLLMQueue` (per-user fair queueing + priority shedding), Postgres `SKIP LOCKED` job queue (`ai-service/app/jobs/worker.py`), LLM serving & load-test measurements (`docs/serving-report.md`, `docs/load-report.md`).
- **Unit VI (Monitoring systems):** Prometheus `/metrics` with bounded cardinality, structured log redaction (`ai-service/app/core/observability.py`), OTel/request-id tracing, Grafana dashboard (`infra/grafana/dashboards/nexus-overview.json`), SLOs & burn-rate alerts (`docs/slo.md`, `infra/alerts.yml`), Operations console (`src/components/ops/AdminOperationsPanel.tsx`).
- **Unit VI (Principles for deploying reliable LLM & agentic systems):** Timeouts, jittered retries, circuit breakers, bulkheads, 6-level degradation ladder (`ai-service/app/core/resilience.py`), chaos drills (`docs/chaos-report.md`), backup/restore (`docs/dr-report.md`), and gated CI/CD (`scripts/release_ai_artifact.py`).
- **Unit III (Quantization for deployment):** Q4_K_M vs Q8_0 vs GPU/hosted serving trade-off table in `docs/serving-report.md`.


## Phase 11 Mapping (CSE473)
- **Unit I (Tokenization & LLMs):** Token-fertility analysis across `en`, `hi`, `pa`, `hi-Latn` (`ai-service/app/core/language.py`, `docs/perf-phase11.md`).
- **Unit II (Prompting & structured output):** Multilingual extraction approaches (`A_direct` vs `B_pivot_en`) with canonical keys (`docs/multilingual-extraction-report.md`).
- **Unit IV (Cross-lingual embeddings, chunking & RAG):** Cross-lingual retrieval strategies (`S1`–`S4`) + Jaccard fairness guard (`docs/crosslingual-retrieval-report.md`) and pivot-verified RAG (`ai-service/app/translation/client.py`).
- **Unit VI (Evaluation, guardrails & responsible AI):** Multilingual red-teaming (homoglyph, RTL-override, Indic-numeral PII), `language_equity.json`, native-reviewer tier gates (`docs/language-equity-report.md`).
