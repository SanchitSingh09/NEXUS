-- CreateEnum
CREATE TYPE "IndexStatus" AS ENUM ('pending', 'indexed', 'failed', 'excluded');

-- CreateEnum
CREATE TYPE "IndexEntityType" AS ENUM ('profile', 'publication', 'project', 'problem');

-- CreateEnum
CREATE TYPE "IndexOperation" AS ENUM ('upsert', 'delete');

-- CreateEnum
CREATE TYPE "IndexJobStatus" AS ENUM ('queued', 'running', 'done', 'failed');

-- CreateEnum
CREATE TYPE "ChunkSourceType" AS ENUM ('bio', 'publication', 'project', 'problem');

-- AlterTable
ALTER TABLE "expert_profiles" ADD COLUMN     "contentHash" TEXT,
ADD COLUMN     "discoverable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "indexStatus" "IndexStatus" NOT NULL DEFAULT 'pending',
ADD COLUMN     "indexedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "researcher_profiles" ADD COLUMN     "contentHash" TEXT,
ADD COLUMN     "discoverable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "indexStatus" "IndexStatus" NOT NULL DEFAULT 'pending',
ADD COLUMN     "indexedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "index_jobs" (
    "id" TEXT NOT NULL,
    "entityType" "IndexEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "operation" "IndexOperation" NOT NULL,
    "status" "IndexJobStatus" NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "index_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chunks" (
    "chunk_id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "entityType" "IndexEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "profileId" TEXT,
    "profileType" "ProfileType",
    "sourceType" "ChunkSourceType" NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "textHash" TEXT NOT NULL,
    "tokenCount" INTEGER NOT NULL,
    "charStart" INTEGER NOT NULL,
    "charEnd" INTEGER NOT NULL,
    "domain" TEXT,
    "sdgTags" INTEGER[],
    "institutionId" TEXT,
    "region" TEXT,
    "availability" TEXT,
    "year" INTEGER,
    "faissId" BIGINT,
    "embeddingModel" TEXT NOT NULL,
    "embeddingVersion" TEXT NOT NULL,
    "chunkerName" TEXT NOT NULL,
    "chunkerVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chunks_pkey" PRIMARY KEY ("chunk_id")
);

-- CreateIndex
CREATE INDEX "index_jobs_status_createdAt_idx" ON "index_jobs"("status", "createdAt");

-- CreateIndex
CREATE INDEX "index_jobs_entityType_entityId_idx" ON "index_jobs"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "chunks_faissId_key" ON "chunks"("faissId");

-- CreateIndex
CREATE INDEX "chunks_docId_idx" ON "chunks"("docId");

-- CreateIndex
CREATE INDEX "chunks_profileId_idx" ON "chunks"("profileId");

-- CreateIndex
CREATE INDEX "chunks_faissId_idx" ON "chunks"("faissId");

-- CreateIndex
CREATE INDEX "chunks_domain_idx" ON "chunks"("domain");

-- Sequence for deterministic int64 FAISS IDs
CREATE SEQUENCE IF NOT EXISTS "chunks_faiss_id_seq";
ALTER TABLE "chunks" ALTER COLUMN "faissId" SET DEFAULT nextval('chunks_faiss_id_seq');
