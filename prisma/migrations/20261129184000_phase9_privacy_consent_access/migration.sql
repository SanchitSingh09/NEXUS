-- Phase 9: Privacy, Granular Visibility, Collaborator Access, Consent & Data Exports (Additive)
ALTER TYPE "Visibility" ADD VALUE IF NOT EXISTS 'organisation_only';
ALTER TYPE "Visibility" ADD VALUE IF NOT EXISTS 'restricted_collaboration';

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "organisationId" TEXT;

ALTER TABLE "problems"
  ADD COLUMN IF NOT EXISTS "organisationId" TEXT;

CREATE TABLE IF NOT EXISTS "challenge_collaborators" (
  "id" TEXT NOT NULL,
  "problemId" TEXT NOT NULL,
  "userId" TEXT,
  "invitedEmail" TEXT NOT NULL,
  "permissionLevel" TEXT NOT NULL DEFAULT 'view',
  "inviteTokenHash" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "invitedById" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3),
  "acceptedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "challenge_collaborators_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "challenge_collaborators_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "challenge_collaborators_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "challenge_collaborators_problemId_invitedEmail_key" ON "challenge_collaborators"("problemId", "invitedEmail");
CREATE INDEX IF NOT EXISTS "challenge_collaborators_problemId_idx" ON "challenge_collaborators"("problemId");
CREATE INDEX IF NOT EXISTS "challenge_collaborators_userId_idx" ON "challenge_collaborators"("userId");
CREATE INDEX IF NOT EXISTS "challenge_collaborators_status_idx" ON "challenge_collaborators"("status");

CREATE TABLE IF NOT EXISTS "consent_records" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "problemId" TEXT,
  "purpose" TEXT NOT NULL,
  "provider" TEXT NOT NULL DEFAULT 'google_gemini',
  "dataCategories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "noticeVersion" TEXT NOT NULL DEFAULT '2026-11-29.v1',
  "status" TEXT NOT NULL DEFAULT 'granted',
  "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "withdrawnAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "consent_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "consent_records_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "consent_records_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "consent_records_userId_purpose_key" ON "consent_records"("userId", "purpose");
CREATE INDEX IF NOT EXISTS "consent_records_userId_idx" ON "consent_records"("userId");

CREATE TABLE IF NOT EXISTS "data_export_requests" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'completed',
  "format" TEXT NOT NULL DEFAULT 'json',
  "storageKey" TEXT,
  "expiresAt" TIMESTAMP(3),
  "downloadedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "data_export_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "data_export_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "data_export_requests_userId_idx" ON "data_export_requests"("userId");
