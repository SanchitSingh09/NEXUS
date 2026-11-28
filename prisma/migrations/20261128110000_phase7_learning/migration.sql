-- AlterTable
ALTER TABLE "feedback_events" ADD COLUMN     "problemId" TEXT,
ADD COLUMN     "profileId" TEXT,
ADD COLUMN     "profileType" "ProfileType",
ADD COLUMN     "rankerVersion" TEXT,
ADD COLUMN     "shownInRunId" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'real',
ADD COLUMN     "surface" TEXT NOT NULL DEFAULT 'matches_tab',
ALTER COLUMN "matchId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "feedbackOptOut" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ranking_impressions" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "userHash" TEXT,
    "runId" TEXT NOT NULL,
    "surface" TEXT NOT NULL DEFAULT 'matches_tab',
    "rankerVersion" TEXT NOT NULL DEFAULT 'baseline_v1.0',
    "shownAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "items" JSONB NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'real',

    CONSTRAINT "ranking_impressions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ranker_models" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "algorithm" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'candidate',
    "trainedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "trainingDatasetId" TEXT,
    "featureList" JSONB NOT NULL,
    "hyperparams" JSONB NOT NULL,
    "metrics" JSONB NOT NULL,
    "artifactPath" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL DEFAULT 'system',
    "notes" TEXT,

    CONSTRAINT "ranker_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_datasets" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceMix" JSONB NOT NULL,
    "nProblems" INTEGER NOT NULL,
    "nPairs" INTEGER NOT NULL,
    "timeRange" JSONB NOT NULL,
    "splitSpec" JSONB NOT NULL,
    "labelSchemeVersion" TEXT NOT NULL,
    "featureSchemaVersion" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "path" TEXT NOT NULL,

    CONSTRAINT "training_datasets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ranker_experiments" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "modelA" TEXT NOT NULL,
    "modelB" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'running',
    "config" JSONB NOT NULL,
    "results" JSONB,

    CONSTRAINT "ranker_experiments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "synthetic_runs" (
    "id" TEXT NOT NULL,
    "generatorVersion" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "seed" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nEvents" INTEGER NOT NULL,

    CONSTRAINT "synthetic_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "explanation_pairs" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "chosen" JSONB NOT NULL,
    "rejected" JSONB NOT NULL,
    "reasonCode" TEXT,
    "raterHash" TEXT NOT NULL,
    "raterType" TEXT NOT NULL DEFAULT 'admin',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "explanation_pairs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ranking_impressions_problemId_shownAt_idx" ON "ranking_impressions"("problemId", "shownAt");

-- CreateIndex
CREATE INDEX "ranking_impressions_runId_idx" ON "ranking_impressions"("runId");

-- CreateIndex
CREATE INDEX "ranking_impressions_source_idx" ON "ranking_impressions"("source");

-- CreateIndex
CREATE INDEX "ranker_models_status_idx" ON "ranker_models"("status");

-- CreateIndex
CREATE INDEX "feedback_events_problemId_createdAt_idx" ON "feedback_events"("problemId", "createdAt");

-- CreateIndex
CREATE INDEX "feedback_events_source_idx" ON "feedback_events"("source");

