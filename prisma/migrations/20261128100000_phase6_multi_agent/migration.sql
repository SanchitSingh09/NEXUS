-- CreateEnum
CREATE TYPE "SubProblemSource" AS ENUM ('ai_suggested', 'user_defined');

-- CreateEnum
CREATE TYPE "TeamRunStatus" AS ENUM ('queued', 'running', 'awaiting_review', 'done', 'partial', 'failed', 'cancelled');

-- CreateEnum
CREATE TYPE "TeamProposalStatus" AS ENUM ('proposed', 'approved', 'rejected', 'superseded', 'needs_review');

-- CreateEnum
CREATE TYPE "MaMessageType" AS ENUM ('TaskAnnouncement', 'Bid', 'NoBid', 'Conflict', 'Counter', 'Assignment', 'Revision', 'Accept', 'Reject', 'Info', 'Error');

-- AlterTable
ALTER TABLE "team_members" ADD COLUMN     "assignmentReason" JSONB,
ADD COLUMN     "endWeek" INTEGER NOT NULL DEFAULT 4,
ADD COLUMN     "hoursPerWeek" INTEGER NOT NULL DEFAULT 8,
ADD COLUMN     "proposedByRunId" TEXT,
ADD COLUMN     "startWeek" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "subProblemId" TEXT;

-- CreateTable
CREATE TABLE "profile_capacity" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "profileType" "ProfileType" NOT NULL,
    "weeklyHoursTotal" INTEGER NOT NULL DEFAULT 16,
    "weeklyHoursCommitted" INTEGER NOT NULL DEFAULT 0,
    "availableFrom" TIMESTAMP(3),
    "maxConcurrentAssignments" INTEGER NOT NULL DEFAULT 2,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "profile_capacity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sub_problems" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "requiredSkills" TEXT[],
    "estimatedEffortWeeks" INTEGER NOT NULL DEFAULT 4,
    "hoursPerWeek" INTEGER NOT NULL DEFAULT 8,
    "priority" INTEGER NOT NULL DEFAULT 1,
    "dependsOn" TEXT[],
    "source" "SubProblemSource" NOT NULL DEFAULT 'ai_suggested',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sub_problems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_runs" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "status" "TeamRunStatus" NOT NULL DEFAULT 'queued',
    "idempotencyKey" TEXT,
    "params" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "stats" JSONB,
    "error" TEXT,

    CONSTRAINT "team_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_proposals" (
    "id" TEXT NOT NULL,
    "teamRunId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "TeamProposalStatus" NOT NULL DEFAULT 'proposed',
    "totalScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "coverage" JSONB NOT NULL,
    "risks" JSONB NOT NULL,
    "timeline" JSONB NOT NULL,
    "members" JSONB NOT NULL,
    "subProblems" JSONB NOT NULL,
    "load" JSONB NOT NULL,
    "summary" TEXT,
    "allocatorUsed" TEXT NOT NULL DEFAULT 'greedy_repair',
    "negotiationRounds" INTEGER NOT NULL DEFAULT 0,
    "relaxationsApplied" TEXT[],
    "weightsVersion" TEXT NOT NULL DEFAULT 'v1.0',
    "pipelineVersion" TEXT NOT NULL DEFAULT 'v6.0',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ma_messages" (
    "id" TEXT NOT NULL,
    "teamRunId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "sender" TEXT NOT NULL,
    "receiver" TEXT NOT NULL,
    "type" "MaMessageType" NOT NULL,
    "round" INTEGER NOT NULL DEFAULT 0,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ma_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allocation_candidates" (
    "id" TEXT NOT NULL,
    "teamRunId" TEXT NOT NULL,
    "subProblemId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "profileType" "ProfileType" NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "components" JSONB NOT NULL,
    "costHours" INTEGER NOT NULL DEFAULT 8,
    "selected" BOOLEAN NOT NULL DEFAULT false,
    "rank" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "allocation_candidates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "profile_capacity_profileId_profileType_key" ON "profile_capacity"("profileId", "profileType");

-- CreateIndex
CREATE INDEX "sub_problems_problemId_idx" ON "sub_problems"("problemId");

-- CreateIndex
CREATE INDEX "team_runs_problemId_startedAt_idx" ON "team_runs"("problemId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "team_runs_problemId_idempotencyKey_key" ON "team_runs"("problemId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "team_proposals_problemId_version_idx" ON "team_proposals"("problemId", "version");

-- CreateIndex
CREATE INDEX "ma_messages_teamRunId_seq_idx" ON "ma_messages"("teamRunId", "seq");

-- CreateIndex
CREATE INDEX "allocation_candidates_teamRunId_subProblemId_idx" ON "allocation_candidates"("teamRunId", "subProblemId");

-- CreateIndex
CREATE INDEX "team_members_profileId_idx" ON "team_members"("profileId");

-- AddForeignKey
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_subProblemId_fkey" FOREIGN KEY ("subProblemId") REFERENCES "sub_problems"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sub_problems" ADD CONSTRAINT "sub_problems_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_runs" ADD CONSTRAINT "team_runs_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_proposals" ADD CONSTRAINT "team_proposals_teamRunId_fkey" FOREIGN KEY ("teamRunId") REFERENCES "team_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_proposals" ADD CONSTRAINT "team_proposals_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ma_messages" ADD CONSTRAINT "ma_messages_teamRunId_fkey" FOREIGN KEY ("teamRunId") REFERENCES "team_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allocation_candidates" ADD CONSTRAINT "allocation_candidates_teamRunId_fkey" FOREIGN KEY ("teamRunId") REFERENCES "team_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

