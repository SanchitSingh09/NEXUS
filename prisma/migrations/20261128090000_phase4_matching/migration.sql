-- CreateEnum
CREATE TYPE "ExplanationStatus" AS ENUM ('generated', 'low_evidence', 'generation_failed', 'not_generated');

-- CreateEnum
CREATE TYPE "MatchRunStatus" AS ENUM ('queued', 'running', 'done', 'partial', 'failed');

-- AlterTable
ALTER TABLE "chunks" ALTER COLUMN "faissId" DROP DEFAULT;
DROP SEQUENCE "chunks_faiss_id_seq";

-- AlterTable
ALTER TABLE "matches" ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "explanationStatus" "ExplanationStatus" NOT NULL DEFAULT 'not_generated',
ADD COLUMN     "pipelineVersion" TEXT,
ADD COLUMN     "problemHash" TEXT,
ADD COLUMN     "profileHash" TEXT,
ADD COLUMN     "rankAtCreation" INTEGER,
DROP COLUMN "rationale",
ADD COLUMN     "rationale" JSONB;

-- CreateTable
CREATE TABLE "match_history" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "profileType" "ProfileType" NOT NULL,
    "previousScore" DOUBLE PRECISION NOT NULL,
    "previousRationale" JSONB,
    "previousEvidence" JSONB,
    "previousStatus" "MatchStatus" NOT NULL,
    "replacedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_runs" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "status" "MatchRunStatus" NOT NULL DEFAULT 'queued',
    "idempotencyKey" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "params" JSONB,
    "stats" JSONB,
    "error" TEXT,

    CONSTRAINT "match_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "explanation_cache" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hitCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "explanation_cache_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "match_history_matchId_idx" ON "match_history"("matchId");

-- CreateIndex
CREATE INDEX "match_history_problemId_profileId_idx" ON "match_history"("problemId", "profileId");

-- CreateIndex
CREATE INDEX "match_runs_problemId_startedAt_idx" ON "match_runs"("problemId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "match_runs_problemId_idempotencyKey_key" ON "match_runs"("problemId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "matches_problemId_profileId_profileType_key" ON "matches"("problemId", "profileId", "profileType");

-- AddForeignKey
ALTER TABLE "match_history" ADD CONSTRAINT "match_history_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_runs" ADD CONSTRAINT "match_runs_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

