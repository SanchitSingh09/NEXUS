# NEXUS Match — Central Project Memory

## 1. Platform Overview & Purpose
**NEXUS Match** is an intelligent collaboration platform that crowdsources real-world societal challenges and connects them with academic researchers, universities, research institutions, and industry experts using semantic analysis, knowledge indexing, and evidence-based matching.

## 2. User Roles
- **`citizen`**: Submits societal challenges, runs AI challenge structuring, reviews matched collaborators, builds shortlists/teams, interacts with Match Assistant.
- **`researcher`**: Maintains academic profile, ORCID, institutional affiliation, research areas, publications, and projects.
- **`expert`**: Maintains industry/practitioner profile, sector, engagement types, and applied projects.
- **`admin`**: Manages moderation, evaluation baselines, external data ingestion, index rebuilds, and system diagnostics (`/admin`).

## 3. Core Platform Modules & Relationships
1. **Public Website (`/`, `/domains`, `/about`, `/how-it-works`):** Introduces NEXUS Match to first-time visitors with public navigation (`Navbar` + `Footer`).
2. **Authenticated Workspace (`WorkspaceShell`):** Shared dark-navy/violet application shell (collapsible sidebar + sticky top header + global search + notifications) across `/dashboard`, `/problems/*`, `/my-problems`, `/researchers/*`, `/experts/*`, `/assistant`, `/profile`, `/account-settings`, `/admin`.
3. **Authentication & Verification (`/auth/*`, `/api/v1/auth/*`):** Argon2id password hashing, JWT access/refresh tokens in httpOnly cookies, CSRF double-submit (`nexus_csrf`), and email verification gate (`EmailVerificationGate`) before challenge submission.
4. **Challenge Submission & AI Analysis (`/problems/new`, `POST /api/v1/ai/problems/structure`):**
   - Supports multimodal inputs via `MultimodalInputFoundation`: Written Description, **Scan Handwritten Notes** (`ScanHandwrittenNotes`), **Upload Documents** (`DocumentUploadWorkspace`: PDF, DOCX, PPTX, XLSX, TXT, MD), and **Describe Your Challenge by Voice** (`VoiceChallengeWorkspace`), plus **Multilingual Support & Canonical Discovery** (`MultilingualChallengeBar`), optional **Improve My Challenge with AI** (`GuidedChallengeAssistant`), **Automatic Draft Saving, Recovery & Versioning** (`/drafts`, `DraftRevision`), **Similar Challenge & Collaboration Discovery** (`RelatedChallengesPanel` & `ChallengeComparisonModal`), and **Privacy, Access Control, Consent & Data Ownership** (`/privacy`, `evaluateProblemAccess()`, `ChallengeCollaborator`, `ConsentRecord`, `DataExportRequest`, `AuditLog`).
   - **Analyse my problem** invokes `GeminiLLMClient` (`gemini-3.1-flash-lite`) via `ai-service` with `extract_v2_reasoning`, `ProblemStructure` schema, and `validate_semantic_consistency()`.
   - Field provenance (`"empty" | "ai" | "user"`) ensures user edits are preserved while new analyses atomically replace stale AI fields.
   - `HowNexusReadsPanel` provides expandable tokenizer (WordPiece/BPE/SentencePiece) and DistilBERT attention diagnostics.
5. **Knowledge Indexing (`ai-service/app/retrieval/`):** Indexes discoverable researcher/expert profiles, publications, and projects into PostgreSQL `chunks`, BM25 lexical index, and FAISS vector store (`BAAI/bge-small-en-v1.5`, 384-d).
6. **Evidence-Based Collaborator Discovery (`/problems/[id]`, `MatchesTabPanel`, `FindCollaboratorsPanel`):**
   - `MatchesTabPanel` runs the multi-stage RAG matching pipeline (`POST /api/v1/problems/[id]/matches/run` → `ai-service /ai/v1/match/run` with SSE progress).
   - `FindCollaboratorsPanel` ("Search Indexed Profiles") provides explicit hybrid/semantic/keyword search with filters, minimum relevance thresholds, weak-evidence penalties, qualitative match strength labels, and provenance badges (`Verified Scholarly Source`, `Profile-Submitted (Unverified)`, `Demonstration / Seed Record`).
7. **Multi-Agent Team Assembly (`TeamBuilderPanel`):** Greedy + Repair allocator (`ai-service/app/api/v1/match` + `teams.py`) over real retrieved collaborator records.
8. **Match Assistant (`MatchAssistantPanel`, `/assistant`):** Grounded conversational agent querying indexed profiles, publications, and shortlists.
9. **Feedback & Learning (`FeedbackEvent`, `RankingImpression`):** Captures shortlist, thumbs-up/down, and contest events for offline evaluation.
10. **Admin & Data Operations (`/admin`):** System health, evaluation runs, and external scholarly ingestion controls (OpenAlex, Crossref, ROR).
