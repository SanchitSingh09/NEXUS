-- CreateEnum
CREATE TYPE "InputMethod" AS ENUM ('text', 'image', 'document', 'voice');

-- CreateEnum
CREATE TYPE "SubmissionProcessingStatus" AS ENUM ('draft', 'uploading', 'uploaded', 'queued', 'processing', 'awaiting_user_review', 'ready_for_analysis', 'completed', 'failed', 'cancelled');

-- AlterTable
ALTER TABLE "problems" ADD COLUMN     "extractedText" TEXT,
ADD COLUMN     "inputMethod" "InputMethod" NOT NULL DEFAULT 'text',
ADD COLUMN     "normalizedText" TEXT,
ADD COLUMN     "originalLanguage" TEXT,
ADD COLUMN     "originalText" TEXT,
ADD COLUMN     "outputLanguage" TEXT,
ADD COLUMN     "processingStatus" "SubmissionProcessingStatus" NOT NULL DEFAULT 'draft',
ADD COLUMN     "submittedAt" TIMESTAMP(3),
ADD COLUMN     "userConfirmedText" TEXT;

-- CreateTable
CREATE TABLE "submission_assets" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "extension" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "inputCategory" "InputMethod" NOT NULL,
    "uploadStatus" "SubmissionProcessingStatus" NOT NULL DEFAULT 'uploaded',
    "processingStatus" "SubmissionProcessingStatus" NOT NULL DEFAULT 'uploaded',
    "processingError" TEXT,
    "pageCount" INTEGER,
    "mediaMetadata" JSONB,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "submission_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "submission_assets_storageKey_key" ON "submission_assets"("storageKey");

-- CreateIndex
CREATE INDEX "submission_assets_problemId_idx" ON "submission_assets"("problemId");

-- CreateIndex
CREATE INDEX "submission_assets_ownerId_idx" ON "submission_assets"("ownerId");

-- CreateIndex
CREATE INDEX "submission_assets_processingStatus_idx" ON "submission_assets"("processingStatus");

-- CreateIndex
CREATE UNIQUE INDEX "submission_assets_problemId_sha256_key" ON "submission_assets"("problemId", "sha256");

-- AddForeignKey
ALTER TABLE "submission_assets" ADD CONSTRAINT "submission_assets_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

