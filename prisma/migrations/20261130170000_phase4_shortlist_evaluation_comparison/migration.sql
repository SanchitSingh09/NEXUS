-- Phase 4: Shortlist Evaluation, Comparison & Decision Tracking
-- Additive migration. No existing data is deleted.

-- ─── New enum ────────────────────────────────────────────────────────────────
CREATE TYPE "CandidateEvalStatus" AS ENUM ('saved', 'under_review', 'strong_candidate', 'selected', 'not_selected');

-- ─── Alter shortlist_items ───────────────────────────────────────────────────
-- Drop the loose note column (was String?, replaced by EvaluationNote table)
-- and add evaluationStatus with a safe default.
ALTER TABLE "shortlist_items"
  DROP COLUMN IF EXISTS "note",
  ADD COLUMN "evaluationStatus" "CandidateEvalStatus" NOT NULL DEFAULT 'saved';

-- Unique constraint: a candidate can only appear once per challenge shortlist
CREATE UNIQUE INDEX IF NOT EXISTS "shortlist_items_shortlistId_profileId_profileType_key"
  ON "shortlist_items"("shortlistId", "profileId", "profileType");

-- Extra lookup index
CREATE INDEX IF NOT EXISTS "shortlist_items_profileId_idx"
  ON "shortlist_items"("profileId");

-- ─── evaluation_notes ────────────────────────────────────────────────────────
CREATE TABLE "evaluation_notes" (
    "id"              TEXT         NOT NULL,
    "shortlistItemId" TEXT         NOT NULL,
    "authorId"        TEXT         NOT NULL,
    "content"         TEXT         NOT NULL,
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"       TIMESTAMP(3) NOT NULL,

    CONSTRAINT "evaluation_notes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "evaluation_notes_shortlistItemId_idx" ON "evaluation_notes"("shortlistItemId");
CREATE INDEX "evaluation_notes_authorId_idx"        ON "evaluation_notes"("authorId");

ALTER TABLE "evaluation_notes"
  ADD CONSTRAINT "evaluation_notes_shortlistItemId_fkey"
    FOREIGN KEY ("shortlistItemId") REFERENCES "shortlist_items"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "evaluation_notes_authorId_fkey"
    FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── evaluator_assessments ───────────────────────────────────────────────────
CREATE TABLE "evaluator_assessments" (
    "id"                     TEXT         NOT NULL,
    "shortlistItemId"        TEXT         NOT NULL,
    "evaluatorId"            TEXT         NOT NULL,
    "researchRelevance"      INTEGER,
    "methodologicalFit"      INTEGER,
    "practicalExperience"    INTEGER,
    "evidenceStrength"       INTEGER,
    "interdisciplinaryValue" INTEGER,
    "overallImpression"      INTEGER,
    "qualitativeComment"     TEXT,
    "createdAt"              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"              TIMESTAMP(3) NOT NULL,

    CONSTRAINT "evaluator_assessments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX  "evaluator_assessments_shortlistItemId_idx" ON "evaluator_assessments"("shortlistItemId");
CREATE INDEX  "evaluator_assessments_evaluatorId_idx"     ON "evaluator_assessments"("evaluatorId");
CREATE UNIQUE INDEX "evaluator_assessments_shortlistItemId_evaluatorId_key"
  ON "evaluator_assessments"("shortlistItemId", "evaluatorId");

ALTER TABLE "evaluator_assessments"
  ADD CONSTRAINT "evaluator_assessments_shortlistItemId_fkey"
    FOREIGN KEY ("shortlistItemId") REFERENCES "shortlist_items"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "evaluator_assessments_evaluatorId_fkey"
    FOREIGN KEY ("evaluatorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── shortlist_decision_log ──────────────────────────────────────────────────
CREATE TABLE "shortlist_decision_log" (
    "id"              TEXT                   NOT NULL,
    "shortlistItemId" TEXT                   NOT NULL,
    "actorId"         TEXT                   NOT NULL,
    "action"          TEXT                   NOT NULL,
    "previousStatus"  "CandidateEvalStatus",
    "newStatus"       "CandidateEvalStatus",
    "meta"            JSONB,
    "createdAt"       TIMESTAMP(3)           NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shortlist_decision_log_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "shortlist_decision_log_shortlistItemId_idx"
  ON "shortlist_decision_log"("shortlistItemId");
CREATE INDEX "shortlist_decision_log_actorId_idx"
  ON "shortlist_decision_log"("actorId");
CREATE INDEX "shortlist_decision_log_shortlistItemId_createdAt_idx"
  ON "shortlist_decision_log"("shortlistItemId", "createdAt");

ALTER TABLE "shortlist_decision_log"
  ADD CONSTRAINT "shortlist_decision_log_shortlistItemId_fkey"
    FOREIGN KEY ("shortlistItemId") REFERENCES "shortlist_items"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "shortlist_decision_log_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── comparison_cache ────────────────────────────────────────────────────────
CREATE TABLE "comparison_cache" (
    "id"              TEXT         NOT NULL,
    "problemId"       TEXT         NOT NULL,
    "profileIds"      TEXT[]       NOT NULL,
    "cacheKey"        TEXT         NOT NULL,
    "insightsSummary" JSONB,
    "dataVersion"     TEXT         NOT NULL,
    "generatedAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt"       TIMESTAMP(3) NOT NULL,

    CONSTRAINT "comparison_cache_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "comparison_cache_cacheKey_key" ON "comparison_cache"("cacheKey");
CREATE INDEX        "comparison_cache_problemId_idx"  ON "comparison_cache"("problemId");
