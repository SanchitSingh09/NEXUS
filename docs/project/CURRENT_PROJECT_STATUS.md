# Current Project Status — NEXUS Match

**Last Updated:** 2026-11-29

## 1. Completed Functionality
- Public landing page, WorkspaceShell authenticated UI, JWT + CSRF + Email verification auth flow.
- Real Google Gemini (`gemini-3.1-flash-lite`) challenge analysis with `extract_v2_reasoning`, semantic consistency validation, request/state isolation, and provenance-aware form editing.
- **Phase 1 Multimodal Submission Foundation:** `SubmissionAsset` & `SubmissionJob` models, `LocalStorageProvider`, private asset upload/download APIs (`/api/v1/submissions/[id]/assets`), and `MultimodalInputFoundation` selector in `/problems/new`.
- **Phase 2 Handwritten Notes & Vision OCR:** `ScanHandwrittenNotes` UI (multi-page PNG/JPEG/WebP up to `SUBMISSION_MAX_IMAGES=5`, drag-and-drop, `Take Photo` rear-camera capture, reorder/rotate/remove, side-by-side zoom/edit/confirm review), `image_prep.py` (EXIF/GPS strip, resize `<=2048px`, quality diagnostics), `POST /ai/v1/submissions/transcribe-images` (Gemini multimodal vision), `POST /api/v1/submissions/[id]/transcribe`, and `PATCH /api/v1/submissions/[id]/assets/reorder`.
- **Phase 3 PDF & Document Intelligence:** `DocumentUploadWorkspace` UI (PDF, DOCX, PPTX, XLSX, TXT, MD up to `SUBMISSION_MAX_DOCUMENTS=5`, drag-and-drop, multi-select, reorder, inline PDF/section/slide/sheet preview, editable consolidated challenge & sourced evidence review), `doc_extractors.py` (PyMuPDF, `python-docx`, `python-pptx`, `openpyxl`, `defusedxml`), `doc_intelligence.py` (scanned-page Vision OCR, prompt-injection sanitization, zero-budget cache, contradiction & unrelated-doc detection), `POST /ai/v1/submissions/process-documents`, and `POST /api/v1/submissions/[id]/process-documents`.
- **Phase 4 Voice Recording & Speech Transcription:** `VoiceChallengeWorkspace` UI (browser `MediaRecorder` + live `AnalyserNode` waveform, pause/resume/stop/cancel, 3-minute configurable limit, audio upload for WAV/MP3/OGG/WEBM/M4A/FLAC/AAC/AIFF, seek/speed audio player, verbatim vs readable transcript editor, optional draft organization), `audio_prep.py` (silence detection/trimming, `mutagen` metadata), `POST /ai/v1/submissions/transcribe-audio`, `POST /api/v1/submissions/[id]/transcribe-audio`, and `POST /api/v1/submissions/[id]/improve-voice-description`.
- **Phase 5 Multilingual Submission & Cross-Language Discovery:** `MultilingualChallengeBar` UI (13 priority languages, auto-detect, mismatch warning, Original/Canonical/Display representation switcher, local RTL rendering for Urdu without flipping app shell), `multilingual_service.py` (Unicode NFC, script detection, single-call Gemini canonicalization + provenance caching, quota-safe pending fallback), `POST /ai/v1/multilingual/process`, `POST /api/v1/ai/multilingual/process`, and cross-language query canonicalization in `POST /ai/v1/search/profiles`.
- Hybrid retrieval (FAISS + BM25 + RRF), CrossEncoder reranking, grounded evidence verification, and `X-Service-Token` auth across all Next.js ↔ `ai-service` routes.
- **Phase 6 Guided Challenge Creation & Improvement:** `GuidedSession` Prisma model (`20261129181000_phase6_guided_sessions`), `guided_service.py` (qualitative completeness assessment, adaptive 6-format follow-up questions, strict-preservation improvement & qualitative research-readiness assessment), `POST /ai/v1/guided/{assess,improve}`, `POST /api/v1/guided/{assess,improve}`, `PATCH /api/v1/guided/[sessionId]`, and `GuidedChallengeAssistant` UI in `/problems/new`.
- **Phase 7 Drafts, Recovery, Versioning & Submission Management:** `DraftRevision` & `SubmissionJob` Prisma models (`20261129182000_phase7_drafts_versions_jobs`), `/drafts` ("My Drafts" workspace with search/filter/sort/rename/duplicate/soft-delete), 1.5s debounced autosave (zero AI quota), IndexedDB offline buffer (`offlineDraftStore.ts`), `409 VERSION_CONFLICT` detection, non-destructive `VersionHistoryDrawer`, Save & Exit, recovery banner, and idempotent `POST /api/v1/submissions/[id]/finalize`.
- Deterministic record provenance classification (`verified_external`, `user_submitted`, `demonstration_seed`).

## 2. Database & External Data Status (Post-Ingestion)
- **PostgreSQL Totals:** `1,022` researchers (`982` OpenAlex + `40` demo seed), `1,120` publications (`1,000` OpenAlex + `120` demo seed, with `24/25` sampled DOIs verified via Crossref), `684` institutions (`669` OpenAlex/ROR + `15` demo seed), `30` expert profiles, `60` projects, `2,651` `external_records`.
- **Search Index:** Rebuilt `profiles` FAISS + BM25 index (`2,232` docs, `2,926` chunks).
- **Admin UI:** `/admin` ("Search Lab" tab) includes `AdminResearchDataPanel` showing live provenance counts, provider status, and ingestion controls.

## 3. Known Limitations
- `demonstration_seed` records remain in PostgreSQL for dev compatibility and are excluded by default (`include_demonstration=false`) from verified collaborator search.
- Industry `expert_profiles` (`30`) and `projects` (`60`) remain demonstration/user records until external practitioner/project datasets are connected.
- Free-tier Gemini `gemini-3.8-flash` experienced `503`/`429` quota exhaustion; `gemini-3.1-flash-lite` is active and verified.
- HEIC/HEIF image decoding is not enabled (`pillow-heif` not installed); PNG, JPEG, and WebP are supported.
- Legacy binary `.doc` format is not supported (native `.docx` is supported).
- AI-generated translations are assistive (not human-certified); `BAAI/bge-small-en-v1.5` uses canonical English representations for cross-language FAISS retrieval rather than native multilingual embeddings.
