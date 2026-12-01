# Current Project Status — NEXUS Match

**Last Updated:** 2026-12-01 (Release Candidate 1.0)

## 1. Completed Functionality
- Public landing page, WorkspaceShell authenticated UI, JWT + CSRF + Email verification auth flow.
- Real Google Gemini (`gemini-3.1-flash-lite`) challenge analysis with `extract_v2_reasoning`, semantic consistency validation, request/state isolation, and provenance-aware form editing.
- **Phase 1 Multimodal Submission Foundation:** `SubmissionAsset` & `SubmissionJob` models, `LocalStorageProvider`, private asset upload/download APIs (`/api/v1/submissions/[id]/assets`), and `MultimodalInputFoundation` selector in `/problems/new`.
- **Phase 2 Handwritten Notes & Vision OCR:** `ScanHandwrittenNotes` UI (multi-page PNG/JPEG/WebP up to `SUBMISSION_MAX_IMAGES=5`, drag-and-drop, `Take Photo` rear-camera capture, reorder/rotate/remove, side-by-side zoom/edit/confirm review), `image_prep.py` (EXIF/GPS strip, resize `<=2048px`, quality diagnostics), `POST /ai/v1/submissions/transcribe-images` (Gemini multimodal vision), `POST /api/v1/submissions/[id]/transcribe`, and `PATCH /api/v1/submissions/[id]/assets/reorder`.
- **Phase 3 PDF & Document Intelligence:** `DocumentUploadWorkspace` UI (PDF, DOCX, PPTX, XLSX, TXT, MD up to `SUBMISSION_MAX_DOCUMENTS=5`, drag-and-drop, multi-select, reorder, inline PDF/section/slide/sheet preview, editable consolidated challenge & sourced evidence review), `doc_extractors.py` (PyMuPDF, `python-docx`, `python-pptx`, `openpyxl`, `defusedxml`), `doc_intelligence.py` (scanned-page Vision OCR, prompt-injection sanitization, zero-budget cache, contradiction & unrelated-doc detection), `POST /ai/v1/submissions/process-documents`, and `POST /api/v1/submissions/[id]/process-documents`.
- **Phase 4 Voice Recording & Speech Transcription:** `VoiceChallengeWorkspace` UI (browser `MediaRecorder` + live `AnalyserNode` waveform, pause/resume/stop/cancel, 3-minute configurable limit, audio upload for WAV/MP3/OGG/WEBM/M4A/FLAC/AAC/AIFF, seek/speed audio player, verbatim vs readable transcript editor, optional draft organization), `audio_prep.py` (silence detection/trimming, `mutagen` metadata), `POST /ai/v1/submissions/transcribe-audio`, `POST /api/v1/submissions/[id]/transcribe-audio`, and `POST /api/v1/submissions/[id]/improve-voice-description`.
- **Phase 5 Multilingual Submission & Cross-Language Discovery:** `MultilingualChallengeBar` UI (13 priority languages, auto-detect, mismatch warning, Original/Canonical/Display representation switcher, local RTL rendering for Urdu without flipping app shell), `multilingual_service.py` (Unicode NFC, script detection, single-call Gemini canonicalization + provenance caching, quota safe pending fallback), `POST /ai/v1/multilingual/process`, `POST /api/v1/ai/multilingual/process`, and cross-language query canonicalization in `POST /ai/v1/search/profiles`.
- Hybrid retrieval (FAISS + BM25 + RRF), CrossEncoder reranking, grounded evidence verification, and `X-Service-Token` auth across all Next.js ↔ `ai-service` routes.
- **Phase 6 Guided Challenge Creation & Improvement:** `GuidedSession` Prisma model (`20261129181000_phase6_guided_sessions`), `guided_service.py` (qualitative completeness assessment, adaptive 6-format follow-up questions, strict-preservation improvement & qualitative research-readiness assessment), `POST /ai/v1/guided/{assess,improve}`, `POST /api/v1/guided/{assess,improve}`, `PATCH /api/v1/guided/[sessionId]`, and `GuidedChallengeAssistant` UI in `/problems/new`.
- **Phase 7 Drafts, Recovery, Versioning & Submission Management:** `DraftRevision` & `SubmissionJob` Prisma models (`20261129182000_phase7_drafts_versions_jobs`), `/drafts` ("My Drafts" workspace with search/filter/sort/rename/duplicate/soft-delete), 1.5s debounced autosave (zero AI quota), IndexedDB offline buffer (`offlineDraftStore.ts`), `409 VERSION_CONFLICT` detection, non-destructive `VersionHistoryDrawer`, Save & Exit, recovery banner, and idempotent `POST /api/v1/submissions/[id]/finalize`.
- **Phase 8 Similar Challenge & Collaboration Discovery:** `ChallengeRelationship` & `ChallengeRelationshipFeedback` Prisma models (`20261129183000_phase8_challenge_relationships`), `similarity_service.py` (multi-dimensional `BAAI/bge-small-en-v1.5` + structural overlap + optional cached Gemini comparison), `POST /ai/v1/similarity/challenges`, `POST /api/v1/problems/similar`, `GET /api/v1/problems/[id]/related`, `POST /api/v1/relationships/[relationshipId]/feedback`, `RelatedChallengesPanel` (in `/problems/new` and `/problems/[id]`), and `ChallengeComparisonModal`.
- **Phase 9 Privacy, Access Control, Consent & Data Ownership:** `ChallengeCollaborator`, `ConsentRecord`, & `DataExportRequest` Prisma models + `organisationId` + 4-mode `Visibility` (`20261129184000_phase9_privacy_consent_access`), centralized `evaluateProblemAccess()` & `sanitizeProblemForViewer()` (`policy.ts`), local `detectPotentialPii()` (`pii.ts`), `recordAuditEvent()` (`audit.ts`), `/privacy` dashboard, collaborator invite/revoke APIs, consent APIs, and 24h expiring JSON export APIs.
- **Phase 10 System Integration & Deployment Readiness:** Full-system audit completed; `prisma validate`, `tsc --noEmit`, `npm run lint` (0 errors), `npm run build` (111 routes), `npm test` (7 suites, 59 unit tests), Python `pytest` suites (83 passed), and isolated `pg_dump`/restore test all verified. Locally operational and deployable with existing self-hosted/Docker infrastructure (`docker-compose.yml`).
- Deterministic record provenance classification (`verified_external`, `user_submitted`, `demonstration_seed`).
- **Matching Engine Correctness & Peer-Invariant Scoring (Release Readiness Stage 1):**
  - Removed cohort min-max normalization from hybrid and cross-encoder rerankers; calibrated absolute sigmoid transformation `1 / (1 + exp(-raw_logit))` guaranteeing identical candidates receive invariant scores regardless of surrounding candidates.
  - Standardized reranker score provenance: `cross_encoder_calibrated`, `rrf_fusion_rank_only`, `llm_ordinal_relevance`, `lexical_bm25_only`.
  - Upgraded evidence coverage tiering: 4-tier model (`Strong` >= 0.70, `Moderate` >= 0.40, `Limited` >= 0.15, `None` < 0.15) with explicit citation counting.
- **Challenge Requirements Integrity & Data Provenance (Release Readiness Stage 2):**
  - Deterministic challenge requirements extraction with strict attribution tracking and explicit fallback when requirements are sparse.
  - Grounded evidence verification: every match citation links to verified DOIs, publications, or research areas with honest demonstration tags (`demonstration_seed` visually flagged).
- **End-to-End Collaboration & AI Resilience (Release Readiness Stage 3):**
  - Added collaboration request workflow (`POST /api/v1/problems/[id]/collaborate`) allowing researchers/experts to request collaboration.
  - Implemented team invitations API (`GET /api/v1/teams/invitations`) and responsive dashboard panel for managing pending invitations.
  - Enabled collaborator matching access: accepted collaborators can view matches; edit-level collaborators can trigger match runs.
  - Enhanced AI resilience in proxy: structured error classification for `AI_QUOTA_EXHAUSTED`, `AI_RATE_LIMITED`, `AI_OVERLOADED`, and `AI_TIMEOUT` (504).
- **Build & Integration Validation (Release Readiness Stage 4):**
  - Offline-safe font stack fallbacks replacing Google Fonts runtime dependencies.
  - Client bundle hygiene: removed Node built-in imports from client-shared modules.
  - Root `.browserslistrc` preventing upward directory traversal in sandboxed builds.
  - Next.js 16 App Router route handler type compliance across all 111 pages and dynamic API routes.
- **Security Audit & Access Control (Release Readiness Stage 5):**
  - Verified role-based access control across all 11 admin endpoints (`requireRole(["admin"])`).
  - Verified double-submit cookie CSRF validation (`requireCsrf: true`) on state mutations.
  - Verified PII sanitization in audit logs and leak-free public/health status endpoints.
- **Critical Regression Recovery: My Challenges Scoping, Dashboard Auth Synchronization & Test Isolation (2026-12-01):**
  - **Issue A Resolution (My Challenges Scoping):** Fixed `src/app/api/v1/problems/route.ts` where unauthenticated requests with `mine=true` erroneously set `submitterId: undefined`, returning up to 50 public problems. Added explicit 401 guard requiring an authenticated session for personal challenges.
  - **Issue B Resolution (Dashboard Auth Synchronization):** Enhanced Next.js `authMiddleware` in `src/lib/auth/middleware.ts` with silent token rotation via `/api/v1/auth/refresh` when `nexus_access` has expired but `nexus_refresh` is valid, eliminating auth desync between Navbar and protected routes (`/dashboard`, `/my-problems`, etc.). Added missing protected routes to `PROTECTED_ROUTES`.
  - **Test Database Isolation & Pollution Prevention:** Updated `tests/integration/api.test.ts` to strictly require `TEST_DATABASE_URL` (skipping in environments where isolated test DB is not configured) and implemented robust pre/post cascading cleanup to ensure integration tests never pollute development or production databases.
  - **Database State Verified:** Safely purged 58 leaked test users and 58 test challenges (`Integration Test Clean Water Sensor`). Genuine user challenges (e.g. Sanchit's 3 challenges including target challenge `242c0529-83bc-4d05-9b2e-6b7d561dde0c` with 8 matches) and all 1,022 researcher profiles remain 100% intact.

## 2. Database & External Data Status (Post-Ingestion)
- **PostgreSQL Totals:** `1,022` researchers (`982` OpenAlex + `40` demo seed), `1,120` publications (`1,000` OpenAlex + `120` demo seed, with `24/25` sampled DOIs verified via Crossref), `684` institutions (`669` OpenAlex/ROR + `15` demo seed), `30` expert profiles, `60` projects, `2,651` `external_records`.
- **Search Index:** Rebuilt `profiles` FAISS + BM25 index (`2,232` docs, `2,926` chunks).
- **Admin UI:** `/admin` ("Search Lab" tab) includes `AdminResearchDataPanel` showing live provenance counts, provider status, and ingestion controls.

## 3. Known Limitations
- `demonstration_seed` records remain in PostgreSQL for dev compatibility and are visually tagged with demonstration badges; excluded by default (`include_demonstration=false`) from verified collaborator search.
- Industry `expert_profiles` (`30`) and `projects` (`60`) remain demonstration/user records until external practitioner/project datasets are connected.
- Free-tier Gemini uses `gemini-3.1-flash-lite` to ensure reliable operation within zero-budget constraints.
- HEIC/HEIF image decoding is not enabled (`pillow-heif` not installed); PNG, JPEG, and WebP are supported.
- Legacy binary `.doc` format is not supported (native `.docx` is supported).
- AI-generated translations are assistive (not human-certified); `BAAI/bge-small-en-v1.5` uses canonical English representations for cross-language FAISS retrieval.
- 187 researchers missing `institutionId`, 400 missing `orcid` — these gaps are displayed as completeness deficits on profile pages.

## 4. Release Candidate Status
- **Status:** Release Candidate 1.0 (MVP) — Ready for academic demonstration, technical evaluation, and controlled user deployment.
