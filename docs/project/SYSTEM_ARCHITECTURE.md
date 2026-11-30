# System Architecture — NEXUS Match

## 1. High-Level Architecture

```mermaid
flowchart LR
  U["Browser (Next.js 16 + React 19)"] -->|"Cookies + CSRF"| WEB["Next.js App Router (/api/v1/*)"]
  WEB -->|"Prisma 6.19"| PG[("PostgreSQL (nexus_match)")]
  WEB -->|"X-Service-Token"| AI["FastAPI ai-service (:8000)"]
  AI -->|"google-genai SDK"| GEM["Google Gemini API (gemini-3.1-flash-lite)"]
  AI -->|"Local Models"| ML["bge-small-en-v1.5 + MiniLM CrossEncoder + DistilBERT"]
  AI -->|"Vector + Lexical"| IDX["FAISS + BM25 Index Store"]
  AI -->|"psycopg"| PG
  ING["Ingestion Engine (ai-service/app/ingestion)"] -->|"HTTPS JSON"| EXT["OpenAlex / Crossref / ROR / ORCID"]
  ING -->|"Idempotent Upsert"| PG
  ING -->|"Incremental Index"| IDX
```

## 2. Frontend Architecture
- **Framework:** Next.js `16.4.6` (Turbopack), React `19.3.0`, TypeScript `5.9.3`.
- **Layout Chrome (`src/components/layout/AppChrome.tsx`):** Renders `Navbar`/`Footer` on `/` and `/auth/*`, and `WorkspaceShell` on all authenticated routes.
- **API Client (`src/lib/api/client.ts`):** Sends credentials, attaches `x-csrf-token`, handles automatic `/auth/refresh` on `401`, and forwards `AbortSignal` for request cancellation.

## 3. Backend & Service-to-Service Auth
- **Next.js Route Handlers (`src/app/api/v1/*`):** Enforce session JWT (`requireRole`), CSRF (`requireCsrf`), rate limiting, and Prisma persistence.
- **Service Auth (`ai-service/app/core/security.py`):** Verifies `X-Service-Token` (and legacy `X-Service-Secret`) via constant-time `hmac.compare_digest` against `SERVICE_SHARED_SECRET`.
- **Timeouts:** `src/lib/ai/proxy.ts` uses `65_000 ms` timeout aligned with `GEMINI_REQUEST_TIMEOUT_MS=60000`.
- **Multimodal & Document Routes:** `/api/v1/submissions/[id]/assets` (magic-byte/container validation, `LocalStorageProvider`, `?inline=1` for images, PDFs & audio), `/assets/reorder`, `/transcribe` (Phase 2 Vision OCR), `/process-documents` (Phase 3 Document Intelligence), `/transcribe-audio` + `/improve-voice-description` (Phase 4 Voice Transcription), `/api/v1/ai/multilingual/process` (Phase 5 Language Detection, Canonicalization & Display Translation), `/api/v1/guided/{assess,improve,[sessionId]}` (Phase 6 Adaptive Guided Creation), `/api/v1/submissions/{,[id],[id]/duplicate,[id]/finalize,[id]/revisions/[revisionId]/restore}` (Phase 7 Drafts, Concurrency, Versioning & Idempotency), `/api/v1/problems/{similar,[id]/related}` + `/api/v1/relationships/[relationshipId]/feedback` (Phase 8 Similar Challenge Discovery & Collaboration), and `/api/v1/problems/[id]/collaborators*` + `/api/v1/privacy/{overview,consents,exports,pii-check}` (Phase 9 Privacy, Consent, Exports & Access Control).
- **Profile & Discovery Routes (Researcher Matching Enhancement):**
  - `GET /api/v1/researchers/[id]` — returns enriched profile with `completeness` (score + missingFields), `fieldProvenance` (per-field source/freshness), `expertiseClaims` (evidence-linked, support-level badged), and `relevantChallenges` (up to 4 public challenges keyword-matched from research areas + interests + skills; private challenges are never exposed).
  - `PATCH /api/v1/researchers/[id]` — owner can update `bio`, `researchAreas`, `secondaryResearchAreas`, `researchInterests`, `availability`, `weeklyHoursCapacity`, `discoverable`; stamps `availabilityConfirmedAt` and upserts `FieldProvenance` on availability changes.
  - `GET /api/v1/experts/[id]` and `PATCH /api/v1/experts/[id]` — same pattern for industry experts; accepts `specialisations`, `collaborationInterests`.
  - `GET /api/v1/problems` — supports `subdomain` (case-insensitive substring filter) and `sort` (`newest` / `updated` / `urgency`); always enforces `visibility=public` for unauthenticated callers.
- **Shortlisting, Candidate Evaluation & Comparison Routes (Phase 4):**
  - `GET /api/v1/shortlists?problemId=[id]` — returns challenge-scoped shortlist with enriched candidate profiles, match scores, 8-dimension breakdown summaries, notes counts, latest note, evaluator assessments, and latest decision log. Enforces challenge ownership or collaborator access.
  - `POST /api/v1/shortlists/items` — adds a candidate to the challenge shortlist with duplicate prevention (`alreadyShortlisted` flag), optional initial status and note, and records a decision log entry.
  - `DELETE /api/v1/shortlists/items` — removes candidate from shortlist, cascading notes, assessments, and decision logs.
  - `PATCH /api/v1/shortlists/items/[id]/status` — updates candidate evaluation status (`saved`, `under_review`, `strong_candidate`, `selected`, `not_selected`) and records an immutable decision log.
  - `GET/POST /api/v1/shortlists/items/[id]/notes` & `PATCH/DELETE /api/v1/shortlists/notes/[noteId]` — private challenge-internal evaluation notes with author attribution and edit/delete controls.
  - `PUT /api/v1/shortlists/items/[id]/assessment` — records structured human evaluator ratings across 6 dimensions on a 1-5 scale (Research Relevance, Methodological Fit, Practical Experience, Evidence Strength, Interdisciplinary Contribution, Overall Impression) plus qualitative comment.
  - `GET /api/v1/shortlists/items/[id]/history` — chronological audit log of candidate evaluation transitions and milestones.
  - `GET/POST /api/v1/problems/[id]/comparison` — side-by-side comparison data synthesis for 2-4 candidates, returning identity & background, 8-dimension matching metrics, core competencies, publications, practical projects, collaboration suitability, and deterministic comparative insights (Strengths, Complementarity, Evaluation Gaps).
  - `/problems/[id]/compare?candidates=...` — dedicated side-by-side comparison workspace with matrix and insights views.

## 4. Search, Retrieval & Background Jobs
- **Vector Store:** FAISS (`ai-service/app/retrieval/vectorstore/`) storing `384`-d normalized `BAAI/bge-small-en-v1.5` embeddings.
- **Lexical Index:** BM25 (`ai-service/app/retrieval/bm25.py`) fused via Reciprocal Rank Fusion (`rrf_fuse` in `fusion.py`).
- **Reranking:** `CrossEncoderReranker` (`cross-encoder/ms-marco-MiniLM-L-6-v2`) in `rerank.py`.
- **Background Workers:** `ai-service/app/jobs/worker.py` + in-process `MatchRunManager` SSE streams for match, team, and assistant runs.

## 5. Docker & Environment Configuration
- `docker-compose.yml` defines profiles `core` (`postgres`, `redis`, `ai-service`, `worker`, `web`, `proxy` Caddy), `llm` (`ollama`), and `obs` (`prometheus`, `grafana`, `otel-collector`, `alertmanager`).
- `ai-service/app/config.py` loads both root `.env` (`../.env`) and `ai-service/.env` (`extra="ignore"`).
