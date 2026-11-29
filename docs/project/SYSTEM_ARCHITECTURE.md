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

## 4. Search, Retrieval & Background Jobs
- **Vector Store:** FAISS (`ai-service/app/retrieval/vectorstore/`) storing `384`-d normalized `BAAI/bge-small-en-v1.5` embeddings.
- **Lexical Index:** BM25 (`ai-service/app/retrieval/bm25.py`) fused via Reciprocal Rank Fusion (`rrf_fuse` in `fusion.py`).
- **Reranking:** `CrossEncoderReranker` (`cross-encoder/ms-marco-MiniLM-L-6-v2`) in `rerank.py`.
- **Background Workers:** `ai-service/app/jobs/worker.py` + in-process `MatchRunManager` SSE streams for match, team, and assistant runs.

## 5. Docker & Environment Configuration
- `docker-compose.yml` defines profiles `core` (`postgres`, `redis`, `ai-service`, `worker`, `web`, `proxy` Caddy), `llm` (`ollama`), and `obs` (`prometheus`, `grafana`, `otel-collector`, `alertmanager`).
- `ai-service/app/config.py` loads both root `.env` (`../.env`) and `ai-service/.env` (`extra="ignore"`).
