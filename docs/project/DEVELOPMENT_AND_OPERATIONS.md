# Development & Operations — NEXUS Match

## 1. Environment Variables (Secret-Free Reference)
- **Root `.env`:** `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `SERVICE_SHARED_SECRET`, `LLM_PROVIDER=gemini`, `GEMINI_API_KEY` (secret, never commit), `GEMINI_MODEL=gemini-3.1-flash-lite`, `GEMINI_MAX_OUTPUT_TOKENS=4096`, `GEMINI_REQUEST_TIMEOUT_MS=60000`, `OPENALEX_MAILTO` (optional polite pool email), `SUBMISSION_MAX_IMAGES=5`, `SUBMISSION_MAX_DOCUMENTS=5`, `SUBMISSION_MAX_AUDIO_SECONDS=180`, `SUBMISSION_MAX_AUDIO_ATTACHMENTS=3`, `SUBMISSION_MAX_FILE_BYTES=15728640`, `SUBMISSION_MAX_TOTAL_DOC_BYTES=52428800`, `SUBMISSION_MAX_TOTAL_PAGES=60`, `GUIDED_MAX_QUESTIONS=5`, `GUIDED_MAX_ROUNDS=2`.
- **`ai-service/.env`:** Loaded alongside root `../.env` by `ai-service/app/config.py`.

## 2. Local Development Commands
- **Install & DB:**
  - `npm install`
  - `npx prisma generate && npm run migrate`
- **Start Next.js Web (`:3000`):** `npm run dev`
- **Start Python AI Service (`:8000`):**
  ```bash
  cd ai-service
  TOKENIZERS_PARALLELISM=false OMP_NUM_THREADS=1 KMP_DUPLICATE_LIB_OK=TRUE \
    uvicorn app.main:app --host 127.0.0.1 --port 8000
  ```
- **Docker Compose:**
  - `docker compose --profile core up -d --build`

## 3. Testing & Verification Commands
- **Frontend & Web API:**
  - `npx prisma validate`
  - `npx tsc --noEmit`
  - `npm run lint`
  - `npm test` (24 Jest suites, 56 tests)
  - `npm run build` (Next.js production build across 110 routes)
- **AI Service:**
  - `cd ai-service && TOKENIZERS_PARALLELISM=false OMP_NUM_THREADS=1 KMP_DUPLICATE_LIB_OK=TRUE pytest -q`

## 4. Database Backup & Restore
- **Backup:** `pg_dump "$DATABASE_URL" > backups/nexus_phase10_backup.sql`
- **Isolated Restore Verification:** `createdb nexus_match_restore_test && psql "$BASE_URL/nexus_match_restore_test" -f backups/nexus_phase10_backup.sql` (verified `1,022` researchers, `1,120` publications, `684` institutions, `91` problems).

## 5. Common Troubleshooting
- **401 Unauthorized on `/ai/v1/*`:** Ensure `X-Service-Token` matches `SERVICE_SHARED_SECRET` in both Next.js and `ai-service`.
- **429 `AI_QUOTA_EXHAUSTED`:** Free-tier Gemini RPM/RPD limit reached; wait or switch `GEMINI_MODEL` to another free-tier Flash model.
- **OpenMP duplicate lib crash on macOS:** Always pass `KMP_DUPLICATE_LIB_OK=TRUE OMP_NUM_THREADS=1 TOKENIZERS_PARALLELISM=false` when running Python torch/FAISS processes.
