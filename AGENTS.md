<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# NEXUS Match — Persistent Project Memory & Engineering Rules

## 1. Project Identity
- **Name:** NEXUS Match
- **Purpose:** Digital platform to crowdsource real-world societal challenges and connect them with academic researchers, universities, research institutions, and industry experts using semantic analysis, knowledge indexing, and evidence-based matching.
- **Intended Users:** Citizens / Problem Submitters, Academic Researchers, Industry Experts, Institutional Administrators.

## 2. Application Architecture
- **Frontend:** Next.js `16.4.6` (App Router, React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS v4). Dark navy/violet workspace (`WorkspaceShell`).
- **Backend API (Web):** Next.js Route Handlers (`/api/v1/*`) with Prisma `6.19.3`, PostgreSQL, JWT (`jose` + httpOnly cookies + CSRF `nexus_csrf`), Argon2 passwords, and `proxyToAiService` / SSE streaming proxies.
- **AI Service:** Python FastAPI (`ai-service/`) on port `8000`, authenticated via `X-Service-Token` (`SERVICE_SHARED_SECRET`).
  - **LLM Provider:** Google Gemini Developer API via official `google-genai` SDK (`GEMINI_MODEL=gemini-3.1-flash-lite`, free-tier, server-side only).
  - **Multimodal & Document Intelligence:** Handwritten image OCR (`image_prep.py` + `submissions_vision.py`), local-first PDF/DOCX/PPTX/XLSX/TXT/MD extraction (`doc_extractors.py` + `doc_intelligence.py` + `submissions_docs.py`), voice recording / audio speech transcription (`audio_prep.py` + `submissions_audio.py`), multilingual detection/canonicalization/RTL support (`multilingual_service.py` + `multilingual.py`), and adaptive guided challenge creation (`guided_service.py` + `guided.py`).
  - **Embeddings & Reranking:** Local `BAAI/bge-small-en-v1.5` (384-d) + `cross-encoder/ms-marco-MiniLM-L-6-v2` + `distilbert-base-uncased` (attention transparency).
  - **Hybrid Retrieval:** FAISS vector store + BM25 lexical index + Reciprocal Rank Fusion (RRF) + deterministic provenance classification.
- **External Scholarly Data:** OpenAlex (primary works/authors/institutions), Crossref (DOI verification & bibliographic metadata), ROR (institutional registry), optional ORCID & Semantic Scholar.

## 3. Non-Negotiable Engineering Rules
1. **Read Project Memory First:** Before modifying architecture, AI, DB, or matching code, read `docs/project/NEXUS_PROJECT_MEMORY.md` and the relevant memory file in `docs/project/`.
2. **Never Fabricate Data:** Never invent researcher profiles, DOIs, publications, affiliations, or match percentages. Clearly distinguish `demonstration_seed`, `user_submitted`, and `verified_external` records.
3. **Secrets & Zero-Budget:** Keep `GEMINI_API_KEY` and all secrets in `.env` (git-ignored). Never print, log, or commit secrets. Never enable paid billing or paid model fallbacks.
4. **Preserve Auth & Isolation:** Maintain RBAC (`requireRole`), CSRF checks, tenant isolation, and per-request AI state isolation.
5. **Verify Before Claiming Done:** Run `pytest`, `tsc --noEmit`, `eslint`, and `npm test` after edits; never report untested code as working.
6. **Keep Project Memory Updated:** Whenever schemas, APIs, AI pipelines, data sources, or status change, update the corresponding document in `docs/project/`.

## 4. Detailed Project Memory (`docs/project/`)
- [NEXUS_PROJECT_MEMORY.md](docs/project/NEXUS_PROJECT_MEMORY.md) — Complete system overview & module map
- [SYSTEM_ARCHITECTURE.md](docs/project/SYSTEM_ARCHITECTURE.md) — Technical stack, APIs, Mermaid diagram, Docker
- [DATABASE_MEMORY.md](docs/project/DATABASE_MEMORY.md) — PostgreSQL & Prisma models, provenance, record counts
- [AI_AND_MATCHING_MEMORY.md](docs/project/AI_AND_MATCHING_MEMORY.md) — Gemini pipeline, taxonomy, hybrid search, ranking, team builder
- [DATA_SOURCES_AND_PROVENANCE.md](docs/project/DATA_SOURCES_AND_PROVENANCE.md) — OpenAlex, Crossref, ROR, ORCID, Semantic Scholar, verification rules
- [DEVELOPMENT_AND_OPERATIONS.md](docs/project/DEVELOPMENT_AND_OPERATIONS.md) — Setup, env vars, commands, backup/restore, troubleshooting
- [ARCHITECTURAL_DECISIONS.md](docs/project/ARCHITECTURAL_DECISIONS.md) — ADRs (Gemini, OpenAlex, Crossref, Provenance, Hybrid Search)
- [CURRENT_PROJECT_STATUS.md](docs/project/CURRENT_PROJECT_STATUS.md) — Live capabilities, DB counts, known limitations, next priorities
- [PROJECT_CHANGELOG.md](docs/project/PROJECT_CHANGELOG.md) — Chronological record of changes and commits
