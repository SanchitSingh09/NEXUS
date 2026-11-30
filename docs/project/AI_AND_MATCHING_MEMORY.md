# AI & Matching Memory — NEXUS Match

## 1. Challenge Analysis Pipeline (`ai-service`)
- **Primary LLM Provider:** Google Gemini Developer API (`google-genai` `2.33.0`) via `GeminiLLMClient` ([gemini.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/llm/gemini.py)).
  - **Model:** `gemini-3.1-flash-lite` (free-tier, `GEMINI_MAX_OUTPUT_TOKENS=4096`, `GEMINI_REQUEST_TIMEOUT_MS=60000`).
  - **Resilience:** Bounded 3-attempt exponential backoff with jitter + `Retry-After` support for transient 5xx/timeouts; immediate fail (no retry) on auth (`401/403`), bad output (`400`), and quota exhaustion (`429`).
  - **Strict No-Mock Policy:** When Gemini is configured, inference errors propagate honestly; user's description and manual edits are preserved in [page.tsx](file:///Users/sanchitsingh/Desktop/NEXUS/src/app/problems/new/page.tsx).
- **Prompts & Taxonomy:**
  - `extract_v2_reasoning` ([templates.yaml](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/llm/prompts/templates.yaml)): Domain-agnostic 8-step conceptual analysis with `<problem_text>` prompt-injection isolation.
  - Hierarchical taxonomy (`TAXONOMY_VERSION = "2.0.0"`) in `taxonomy.py` + `ProblemStructure` schema + `validate_semantic_consistency()` in `consistency.py`.
- **State & Cache Isolation:**
  - Frontend tracks per-field provenance (`"empty" | "ai" | "user"`), `latestRequestSeqRef`, `AbortSignal`, and `isAnalysisStale`.
  - Backend `_EXTRACT_CACHE` is keyed by `(text_hash, variant, model_id, SCHEMA_VERSION, TAXONOMY_VERSION, LOCAL_ENGINE_VERSION)` using `copy.deepcopy()`.
- **Multimodal Handwritten Vision OCR (Phase 2):**
  - `preprocess_handwritten_image()` ([image_prep.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/services/image_prep.py)) normalizes EXIF orientation, strips all EXIF/GPS metadata, rejects oversized images (`>24M` pixels or `>6000px` edge), resizes to `<=2048px`, and computes quality flags (`low_resolution`, `poor_illumination`, `severe_glare`, `low_contrast`, `blurry`).
  - `POST /ai/v1/submissions/transcribe-images` ([submissions_vision.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/api/v1/submissions_vision.py)) sends ordered PNG/JPEG/WebP bytes via `GeminiLLMClient.generate_multimodal()` (`types.Part.from_bytes`) and validates against `HandwrittenTranscriptionResult` ([transcription.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/schemas/transcription.py)). Uncertain/unreadable regions are flagged (`[UNCERTAIN: ...]` / `[UNREADABLE]`), never fabricated.
- **Document Intelligence Pipeline (Phase 3):**
  - **Local-First Extraction ([doc_extractors.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/services/doc_extractors.py)):** Validates magic bytes/containers, ZIP-bomb/traversal/macro/external-`.rels` (`defusedxml`), encrypted/corrupted PDFs. Uses PyMuPDF (`fitz`) for text/tables + scanned-page detection, `python-docx` for logical-order DOCX + tables, `python-pptx` for slide-order PPTX + speaker notes + tables, and `openpyxl` for XLSX values + uncached formula warnings + hidden sheet detection.
  - **Smart Gemini Consolidation & Academic Document Classification ([doc_intelligence.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/services/doc_intelligence.py)):** Sends only scanned PDF pages to Gemini Vision OCR, samples substantive sections across the whole document (title/abstract, methods, results, conclusion) before middle sections, caches by `(sha256s, DOC_EXTRACTION_VERSION, TAXONOMY_VERSION, DOC_ACADEMIC_ANALYSIS_VERSION, model, allow_unrelated_combine)`, strips prompt-injection phrases inside `<untrusted_documents>`, produces `DocumentChallengeExtraction`, and separately computes `DocumentAcademicClassification` (document type, central research problem/question/contribution, taxonomy-validated primary/secondary domains, subdomains, research areas, methods, sourced `evidence_references`, and honest `uncertainty_state` including `insufficient_content`, `taxonomy_gap`, and `extraction_incomplete`). Preserves local extractions on quota exhaustion.
- **Voice & Audio Transcription (Phase 4):**
  - `inspect_and_prepare_audio()` ([audio_prep.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/services/audio_prep.py)) validates WAV/MP3/OGG/WEBM/M4A/FLAC/AAC/AIFF, extracts duration/sample-rate/channels via `wave` & `mutagen`, skips Gemini on silent WAVs (`rms < 35`), trims >1.5s leading/trailing silence into a separate processing copy, and enforces `SUBMISSION_MAX_AUDIO_SECONDS=180`.
  - `POST /ai/v1/submissions/transcribe-audio` ([submissions_audio.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/api/v1/submissions_audio.py)) sends inline audio via `GeminiLLMClient.generate_audio()` (`types.Part.from_bytes`), caches by `(sha256, AUDIO_TRANSCRIPTION_VERSION, model)`, and returns verbatim + readable transcripts in the original spoken language.
- **Multilingual & Cross-Language Discovery (Phase 5):**
  - `detect_language_locally()` & `process_multilingual_text()` ([multilingual_service.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/services/multilingual_service.py)) perform zero-token Unicode NFC normalization, script detection across 13 priority languages (including RTL `ur`), and single-call Gemini canonicalization + display translation with provenance caching (`MULTILINGUAL_VERSION="5.0.0"`).
  - Cross-language semantic search in [search.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/api/v1/search.py) canonicalizes non-English queries into English before embedding with `BAAI/bge-small-en-v1.5` (`384`-d), preserving vector-space compatibility with the `2,926`-chunk `profiles` FAISS index.
- **Guided Challenge Creation & Improvement (Phase 6):**
  - `assess_and_generate_questions()` & `improve_challenge_description()` ([guided_service.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/services/guided_service.py)) assess informational completeness qualitatively, generate up to 5 adaptive plain-language questions (`free_text`, `single_select`, `multi_select`, `numeric_approx`, `optional_geography`, `existing_efforts`) with round limits (`GUIDED_MAX_ROUNDS=2`), and organize confirmed answers into an improved description without inventing facts or overwriting `originalDescription`.
- **Similar Challenge & Duplicate Discovery (Phase 8):**
  - `discover_similar_challenges()` ([similarity_service.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/services/similarity_service.py)) embeds canonical descriptions with `BAAI/bge-small-en-v1.5` (`384`-d), scores multi-dimensional structural overlap (domain, skills, stakeholders, geography, SDGs), classifies relationships (`potential_duplicate`, `closely_related`, `complementary`, `broadly_associated`, `unrelated`, `insufficient_evidence`), and optionally refines top `<=2` strong candidates with cached Gemini explanations.

## 2. Collaborator Discovery & Matching Pipeline
- **Embedding Model:** `BAAI/bge-small-en-v1.5` (`384`-d normalized vectors).
- **Hybrid Retrieval ([search.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/api/v1/search.py)):**
  - Semantic FAISS search + BM25 lexical search fused via RRF (`rrf_fuse`).
  - **Minimum Relevance Thresholds:** Filters out unrelated hits (`max_sim < 0.56` without keyword overlap; `low_evidence` penalized by `0.72` and filtered below `0.60` without keywords). Returns `no_satisfactory_matches: true` rather than padding to `k=10`.
  - **Qualitative Match Strength:** `Strong relevance`, `Relevant`, `Potentially complementary`, `Insufficient evidence` (no arbitrary percentages).
- **Multi-Dimensional Scoring (`v2.0`) & Complementary Expertise ([final_score.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/scoring/final_score.py), [complementarity.py](file:///Users/sanchitsingh/Desktop/NEXUS/ai-service/app/scoring/complementarity.py)):**
  - Evaluates 8 independent dimensions (`research_expertise` 0.24, `publication_relevance` 0.22 with diminishing returns over top-3 papers, `project_relevance` 0.14, `skill_overlap` 0.14, `experience_relevance` 0.10, `contextual_relevance` 0.06, `availability_fit` 0.05, `recency` 0.05) while preserving `FORBIDDEN_SCORING_FEATURES` fairness guards.
  - Missing/not-applicable dimensions (e.g. `publication_relevance` for industry experts) are marked `not_evaluated` and active weights are normalized rather than penalizing experts.
  - Separates relevance from `evidence_coverage` (`Strong coverage` / `Moderate coverage` / `Limited coverage`) and identifies `complementary_to_lead` & `uncovered_requirements` via `extract_challenge_requirements()` and `analyze_complementary_expertise()`.
- **Reranking & Grounded Explanations (`rerank.py`, `rag/pipeline.py`, `verification/grounding.py`):**
  - `CrossEncoderReranker` (`cross-encoder/ms-marco-MiniLM-L-6-v2`) + evidence-pack citation verification.
- **Team Builder & Match Assistant:** Uses retrieved indexed records via Greedy + Repair (`teams.py`) and grounded RAG (`agent.py`).

## 3. Profile Intelligence & Evidence-Linked Expertise (Phase 3)
- **`profile-foundation.ts` ([src/lib/research/profile-foundation.ts](file:///Users/sanchitsingh/Desktop/NEXUS/src/lib/research/profile-foundation.ts)):**
  - `classifyFreshness(confirmedAt, externalSyncAt)` → `recently_confirmed` / `externally_updated` / `older_information` / `unknown_freshness` (60-day threshold).
  - `evaluateExpertiseSupport(links[])` → `supportLevel`: `independently_verified` / `multi_source_supported` / `publication_supported` / `self_declared` / `insufficient_evidence`. Synthetic seed evidence is always excluded (`isSynthetic: true`).
  - `evaluateProfileCompleteness(input)` → percentage score + `missingFields[]` + `unconfirmedFields[]`. Researcher scoring checks 6 fields including `orcid`; expert scoring checks 5 fields without academic publications (industry experts are not penalised for absent publications).
  - `resolveEntityConservatively(incoming, existing)` → `confirmed_match` only on ORCID/OpenAlex-ID match; name-only produces `flag_for_review` or `keep_separate`; conflicting ORCIDs on same name → `keep_separate`.
  - `extractProfileMatchKeywords(terms[])` → deduplicated domain terms, stopwords removed, used to surface `relevantChallenges` on profile pages.
- **Researcher & Expert Profile Pages:**
  - `GET /api/v1/researchers/[id]` and `GET /api/v1/experts/[id]` now return `completeness` (score + missingFields), `fieldProvenance` (per-field source), `expertiseClaims` (evidence-linked, support-level badged), and `relevantChallenges` (up to 4, `visibility=public`, keyword-matched — private challenges are never exposed).
  - `PATCH /api/v1/researchers/[id]` accepts `bio`, `researchAreas`, `secondaryResearchAreas`, `researchInterests`, `availability`, `weeklyHoursCapacity`, `discoverable`; stamps `availabilityConfirmedAt` and upserts `FieldProvenance(user_confirmed)` on availability updates.
  - `PATCH /api/v1/experts/[id]` accepts `specialisations`, `collaborationInterests`, `availability`, `weeklyHoursCapacity`, `discoverable`; same provenance stamping.
- **Explore Challenges Filtering (`problemsRepository.list()`):**
  - `subdomain` filter: case-insensitive `contains` on `Problem.subdomain`.
  - `sort` parameter: `newest` (createdAt DESC), `updated` (updatedAt DESC), `urgency` (urgency enum DESC then createdAt DESC).
  - SDG context badges rendered on image-led challenge cards in `src/app/problems/page.tsx`.
