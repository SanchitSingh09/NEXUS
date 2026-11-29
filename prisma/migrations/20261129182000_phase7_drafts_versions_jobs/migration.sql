-- Phase 7: Draft Versioning, Optimistic Concurrency, Idempotency & Processing Jobs (Additive)
ALTER TABLE "problems"
  ADD COLUMN IF NOT EXISTS "draftVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "workflowStage" TEXT NOT NULL DEFAULT 'input',
  ADD COLUMN IF NOT EXISTS "draftState" JSONB,
  ADD COLUMN IF NOT EXISTS "submissionIdempotencyKey" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "retentionExpiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "problems_submissionIdempotencyKey_key" ON "problems"("submissionIdempotencyKey");

CREATE TABLE IF NOT EXISTS "draft_revisions" (
  "id" TEXT NOT NULL,
  "problemId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "versionNumber" INTEGER NOT NULL,
  "contentFingerprint" TEXT NOT NULL,
  "actorType" TEXT NOT NULL DEFAULT 'user',
  "operationType" TEXT NOT NULL DEFAULT 'autosave',
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "draftState" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "draft_revisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "draft_revisions_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "draft_revisions_problemId_versionNumber_idx" ON "draft_revisions"("problemId", "versionNumber");
CREATE INDEX IF NOT EXISTS "draft_revisions_userId_idx" ON "draft_revisions"("userId");

CREATE TABLE IF NOT EXISTS "submission_jobs" (
  "id" TEXT NOT NULL,
  "problemId" TEXT NOT NULL,
  "assetId" TEXT,
  "operationType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'queued',
  "configVersion" TEXT,
  "retryCount" INTEGER NOT NULL DEFAULT 0,
  "errorCategory" TEXT,
  "errorMessage" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "submission_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "submission_jobs_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "submission_jobs_problemId_status_idx" ON "submission_jobs"("problemId", "status");
