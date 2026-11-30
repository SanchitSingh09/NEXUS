-- AlterTable
ALTER TABLE "challenge_collaborators" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "challenge_relationships" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "consent_records" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "expert_profiles" ADD COLUMN     "affiliationConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "availabilityConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "certifications" JSONB,
ADD COLUMN     "collaborationInterests" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "specialisations" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "workHistory" JSONB;

-- AlterTable
ALTER TABLE "guided_sessions" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "problems" ALTER COLUMN "visibility" SET DEFAULT 'private';

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "fundingInfo" TEXT,
ADD COLUMN     "participatingInstitutions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "projectUrl" TEXT,
ADD COLUMN     "source" TEXT,
ADD COLUMN     "verificationStatus" TEXT NOT NULL DEFAULT 'self_declared';

-- AlterTable
ALTER TABLE "publications" ADD COLUMN     "authors" JSONB,
ADD COLUMN     "publisher" TEXT,
ADD COLUMN     "retrievedAt" TIMESTAMP(3),
ADD COLUMN     "source" TEXT;

-- AlterTable
ALTER TABLE "researcher_profiles" ADD COLUMN     "affiliationConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "availabilityConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "lastExternalSyncAt" TIMESTAMP(3),
ADD COLUMN     "researchInterests" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "researchMethods" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "secondaryResearchAreas" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "submission_jobs" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateTable
CREATE TABLE "expertise_claims" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "profileType" "ProfileType" NOT NULL,
    "claimLabel" TEXT NOT NULL,
    "claimType" TEXT NOT NULL DEFAULT 'primary_area',
    "supportLevel" TEXT NOT NULL DEFAULT 'self_declared',
    "evidenceCount" INTEGER NOT NULL DEFAULT 0,
    "sourceSummary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expertise_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expertise_evidence_links" (
    "id" TEXT NOT NULL,
    "claimId" TEXT NOT NULL,
    "evidenceType" TEXT NOT NULL,
    "evidenceId" TEXT NOT NULL,
    "sourceProvider" TEXT,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expertise_evidence_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_provenance" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "fieldName" TEXT NOT NULL,
    "sourceProvider" TEXT NOT NULL,
    "externalRecordId" TEXT,
    "sourceUrl" TEXT,
    "verificationStatus" TEXT NOT NULL DEFAULT 'unverified',
    "verificationMethod" TEXT,
    "retrievedAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "recordVersion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "field_provenance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "expertise_claims_profileId_profileType_idx" ON "expertise_claims"("profileId", "profileType");

-- CreateIndex
CREATE INDEX "expertise_claims_supportLevel_idx" ON "expertise_claims"("supportLevel");

-- CreateIndex
CREATE UNIQUE INDEX "expertise_claims_profileId_profileType_claimLabel_claimType_key" ON "expertise_claims"("profileId", "profileType", "claimLabel", "claimType");

-- CreateIndex
CREATE INDEX "expertise_evidence_links_claimId_idx" ON "expertise_evidence_links"("claimId");

-- CreateIndex
CREATE INDEX "expertise_evidence_links_evidenceType_evidenceId_idx" ON "expertise_evidence_links"("evidenceType", "evidenceId");

-- CreateIndex
CREATE UNIQUE INDEX "expertise_evidence_links_claimId_evidenceType_evidenceId_key" ON "expertise_evidence_links"("claimId", "evidenceType", "evidenceId");

-- CreateIndex
CREATE INDEX "field_provenance_entityType_entityId_idx" ON "field_provenance"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "field_provenance_sourceProvider_verificationStatus_idx" ON "field_provenance"("sourceProvider", "verificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "field_provenance_entityType_entityId_fieldName_key" ON "field_provenance"("entityType", "entityId", "fieldName");

-- AddForeignKey
ALTER TABLE "expertise_evidence_links" ADD CONSTRAINT "expertise_evidence_links_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "expertise_claims"("id") ON DELETE CASCADE ON UPDATE CASCADE;
