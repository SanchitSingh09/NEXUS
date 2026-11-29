-- Phase 6: Guided Challenge Creation & Adaptive Questioning Sessions (Additive)
CREATE TABLE IF NOT EXISTS "guided_sessions" (
  "id" TEXT NOT NULL,
  "problemId" TEXT,
  "userId" TEXT NOT NULL,
  "originalDescription" TEXT NOT NULL,
  "contentFingerprint" TEXT NOT NULL,
  "languageCode" TEXT NOT NULL DEFAULT 'en',
  "assessmentStatus" TEXT,
  "assessmentSummary" TEXT,
  "questions" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "answers" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "skippedQuestionIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "improvedDescription" TEXT,
  "userEditedDescription" TEXT,
  "changeSummary" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "readinessStatus" TEXT,
  "readinessSummary" TEXT,
  "confirmationStatus" TEXT NOT NULL DEFAULT 'pending',
  "modelVersion" TEXT,
  "promptVersion" TEXT,
  "roundCount" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'active',
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "guided_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "guided_sessions_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "guided_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "guided_sessions_userId_idx" ON "guided_sessions"("userId");
CREATE INDEX IF NOT EXISTS "guided_sessions_problemId_idx" ON "guided_sessions"("problemId");
CREATE INDEX IF NOT EXISTS "guided_sessions_status_idx" ON "guided_sessions"("status");
