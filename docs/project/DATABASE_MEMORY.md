# Database Memory — PostgreSQL & Prisma (`prisma/schema.prisma`)

## 1. Database Engine & Migrations
- **Engine:** PostgreSQL (`nexus_match`) accessed by Next.js via Prisma `6.19.3` (`@prisma/client`) and by `ai-service` via `psycopg` v3.
- **Backup Location:** `backups/nexus_pre_ingestion_backup.sql` (2.3 MB pre-ingestion snapshot, git-ignored).
- **Migrations (`prisma/migrations/`):** `init`, `phase3_indexing`, `phase4_matching`, `phase5_agent`, `phase6_multi_agent`, `phase7_learning`, `phase8_safety_eval`, `phase11_multilingual`, `phase12_model_data_api_integrations`, `20261129173000_phase1_multimodal_foundation`, `20261129181000_phase6_guided_sessions`, `20261129182000_phase7_drafts_versions_jobs`, `20261129183000_phase8_challenge_relationships`, `20261129184000_phase9_privacy_consent_access`, `20261130101003_phase1_researcher_provenance_expertise`, `20261130170000_phase4_shortlist_evaluation_comparison`.

## 2. Core Domain & Provenance Tables
- **`users`** (`id`, `email` unique, `passwordHash`, `fullName`, `role`, `emailVerified`, `deletedAt`): Auth & ownership root.
- **`institutions`** (`id`, `name`, `country`, `city`, `website`, `rorId`): Normalised academic & industry organisations.
- **`researcher_profiles`** (`id`, `userId` unique, `institutionId` FK, `title`, `department`, `bio`, `researchAreas[]`, `orcid`, `availability`, `discoverable`, `indexStatus`, `contentHash`): Academic researcher records.
- **`expert_profiles`** (`id`, `userId` unique, `institutionId` FK, `jobTitle`, `industrySector`, `engagementTypes[]`, `availability`, `discoverable`, `indexStatus`, `contentHash`): Industry/practitioner profiles.
- **`publications`** (`id`, `researcherProfileId` FK, `title`, `abstract`, `year`, `venue`, `url`, `doi`, `keywords[]`): Scholarly works linked to researchers.
- **`projects`** (`id`, `ownerProfileId`, `ownerType`, `title`, `summary`, `outcome`, `year`, `domain`, `status`): Research/applied projects.
- **`skills` / `profile_skills`**: Canonical skill taxonomy and many-to-many profile skill levels (`1..5`).
- **`domains` / `sdgs` / `problems` / `problem_sdgs`**: Societal challenges (`structured` JSONB, `extractedText`, `userConfirmedText`, `processingStatus`, `urgency`, `visibility`, `status`).
- **`submission_assets`**: Uploaded multimodal attachments (`problemId`, `ownerId`, `storageKey`, `mimeType`, `extension`, `sizeBytes`, `sha256`, `inputCategory`, `pageCount`, `mediaMetadata` JSONB storing page/doc order, rotation, document extraction summaries, or audio `durationSeconds`/`sampleRate`/`channels`/`languageCode`/`verbatimTranscript`/`readableTranscript`, `processingStatus`).
- **`guided_sessions`**: Phase 6 adaptive challenge-guidance sessions (`userId`, `problemId`, `originalDescription`, `contentFingerprint`, `assessmentStatus`, `questions` JSONB, `answers` JSONB, `skippedQuestionIds`, `improvedDescription`, `userEditedDescription`, `changeSummary` JSONB, `readinessStatus`, `confirmationStatus`, `roundCount`, `expiresAt`).
- **`draft_revisions` & `submission_jobs`**: Phase 7 non-destructive draft revision snapshots (`problemId`, `versionNumber`, `contentFingerprint`, `actorType`, `operationType`, `title`, `description`, `draftState`) and persistent processing job tracking (`problemId`, `assetId`, `operationType`, `status`, `retryCount`, `errorCategory`). `Problem` also stores `draftVersion`, `workflowStage`, `draftState`, `submissionIdempotencyKey`, `deletedAt`, and `retentionExpiresAt`.
- **`challenge_relationships` & `challenge_relationship_feedbacks`**: Phase 8 persisted challenge relationships (`sourceProblemId`, `targetProblemId`, `relationshipType`, `comparisonVersion`, `discoveryMethod`, `explanation` JSONB, `comparisonRows` JSONB, `reviewStatus`, `@@unique([sourceProblemId, targetProblemId])`) and user feedback (`relevant`, `not_relevant`, `incorrect_duplicate`, `related_not_duplicate`, `useful_collaboration`).
- **`challenge_collaborators`, `consent_records` & `data_export_requests`**: Phase 9 granular collaborator grants (`view`/`comment`/`edit`, SHA-256 `inviteTokenHash`, immediate revocation), persistent Google Gemini processing consent records (`granted`/`withdrawn`, `noticeVersion`), and 24-hour expiring JSON data export requests. `Visibility` enum supports `public`, `private`, `organisation_only`, and `restricted_collaboration`, with `organisationId` on `users` and `problems`.
- **`chunks`**: Indexed text chunks (`entityType`, `entityId`, `sourceType`, `faissId`, `contentHash`, `metadata` JSONB).
- **`matches` / `match_runs` / `explanation_cache` / `shortlists` / `feedback_events`**: Matching runs, grounded evidence explanations, shortlists, and relevance feedback.
- **`shortlist_items` / `evaluation_notes` / `evaluator_assessments` / `shortlist_decision_log` / `comparison_cache`** *(Phase 4 Shortlist Evaluation & Comparison)*:
  - `shortlist_items`: Unique challenge shortlist membership (`shortlistId`, `profileId`, `profileType`, `evaluationStatus` enum `CandidateEvalStatus` (`saved`, `under_review`, `strong_candidate`, `selected`, `not_selected`), `@@unique([shortlistId, profileId, profileType])`).
  - `evaluation_notes`: Private challenge-internal qualitative notes (`shortlistItemId`, `authorId`, `content`, `createdAt`, `updatedAt`).
  - `evaluator_assessments`: Multi-criteria structured evaluator scoring on 1-5 scale (`shortlistItemId`, `evaluatorId`, `researchRelevance`, `methodologicalFit`, `practicalExperience`, `evidenceStrength`, `interdisciplinaryValue`, `overallImpression`, `qualitativeComment`, `@@unique([shortlistItemId, evaluatorId])`).
  - `shortlist_decision_log`: Immutable timeline of evaluation transitions and selection milestones (`shortlistItemId`, `actorId`, `action`, `previousStatus`, `newStatus`, `meta` JSONB, `createdAt`).
  - `comparison_cache`: Side-by-side comparison synthesis cache (`problemId`, `profileIds`, `cacheKey` unique, `insightsSummary` JSONB, `dataVersion`, `expiresAt`).
- **`external_sources` / `external_records` / `import_jobs` / `entity_links`**:
  - `external_records` enforces `@@unique([source, externalId, entityType])` for idempotent ingestion and links external IDs (`openalex`, `crossref`, `ror`, `orcid`) to internal `entityId` with `payloadHash`, `licence`, `attributionText`, `retrievedAt`, and `status`.
  - `import_jobs` tracks ingestion runs (`source`, `type`, `params`, `status`, `counters`, `startedAt`, `finishedAt`, `error`).
- **`expertise_claims` / `expertise_evidence_links` / `field_provenance`** *(Phase 1 Researcher Foundation)*:
  - `expertise_claims` (`profileId`, `profileType`, `claimLabel`, `claimType`, `supportLevel`, `evidenceCount`, `sourceSummary`) and `expertise_evidence_links` (`claimId`, `evidenceType`, `evidenceId`, `sourceProvider`, `confidence`, `note`) link researcher/expert expertise claims to publications, projects, external records, or user statements without promoting inferred claims to verified expertise.
  - `field_provenance` (`entityType`, `entityId`, `fieldName`, `sourceProvider`, `externalRecordId`, `sourceUrl`, `verificationStatus`, `verificationMethod`, `retrievedAt`, `confirmedAt`, `recordVersion`) stores field-level source attribution and freshness.
  - `ResearcherProfile` and `ExpertProfile` also store `secondaryResearchAreas`, `researchMethods`, `researchInterests`, `specialisations`, `collaborationInterests`, `workHistory`, `certifications`, `availabilityConfirmedAt`, `affiliationConfirmedAt`, and `lastExternalSyncAt`.

## 3. Database Record Counts & Provenance Reconciliation (2026-11-29)
| Model / Table | Baseline (Demo Seed) | Post-Ingestion Total | External Verified (`OpenAlex/Crossref/ROR`) |
|---|---:|---:|---:|
| `researcher_profiles` | 40 | 1,022 | 982 |
| `expert_profiles` | 30 | 30 | 0 (not auto-generated from academics) |
| `publications` | 120 | 1,120 | 1,000 |
| `projects` | 60 | 60 | 0 (not fabricated from publications) |
| `institutions` | 15 | 684 | 669 |
| `external_records` | 0 | 2,651 | 2,651 |
