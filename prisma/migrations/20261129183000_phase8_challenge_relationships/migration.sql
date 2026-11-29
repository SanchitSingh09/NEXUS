-- Phase 8: Challenge Relationships & Relationship Feedback (Additive)
CREATE TABLE IF NOT EXISTS "challenge_relationships" (
  "id" TEXT NOT NULL,
  "sourceProblemId" TEXT NOT NULL,
  "targetProblemId" TEXT NOT NULL,
  "relationshipType" TEXT NOT NULL,
  "comparisonVersion" TEXT NOT NULL DEFAULT '8.0.0',
  "discoveryMethod" TEXT NOT NULL DEFAULT 'hybrid_semantic_structured',
  "explanation" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "comparisonRows" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "reviewStatus" TEXT NOT NULL DEFAULT 'active',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "challenge_relationships_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "challenge_relationships_sourceProblemId_fkey" FOREIGN KEY ("sourceProblemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "challenge_relationships_targetProblemId_fkey" FOREIGN KEY ("targetProblemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "challenge_relationships_sourceProblemId_targetProblemId_key" ON "challenge_relationships"("sourceProblemId", "targetProblemId");
CREATE INDEX IF NOT EXISTS "challenge_relationships_sourceProblemId_idx" ON "challenge_relationships"("sourceProblemId");
CREATE INDEX IF NOT EXISTS "challenge_relationships_targetProblemId_idx" ON "challenge_relationships"("targetProblemId");
CREATE INDEX IF NOT EXISTS "challenge_relationships_relationshipType_idx" ON "challenge_relationships"("relationshipType");

CREATE TABLE IF NOT EXISTS "challenge_relationship_feedbacks" (
  "id" TEXT NOT NULL,
  "relationshipId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "feedbackType" TEXT NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "challenge_relationship_feedbacks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "challenge_relationship_feedbacks_relationshipId_fkey" FOREIGN KEY ("relationshipId") REFERENCES "challenge_relationships"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "challenge_relationship_feedbacks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "challenge_relationship_feedbacks_relationshipId_userId_key" ON "challenge_relationship_feedbacks"("relationshipId", "userId");
CREATE INDEX IF NOT EXISTS "challenge_relationship_feedbacks_relationshipId_idx" ON "challenge_relationship_feedbacks"("relationshipId");
