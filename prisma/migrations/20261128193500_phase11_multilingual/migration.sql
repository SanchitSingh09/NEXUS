-- Phase 11: Multilingual Support (Expand-safe migration)

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "preferredUiLocale" TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS "preferredOutputLocale" TEXT,
  ADD COLUMN IF NOT EXISTS "autoTranslateContent" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "showOriginalByDefault" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "languages" (
  "code" TEXT NOT NULL,
  "nameEn" TEXT NOT NULL,
  "nameNative" TEXT NOT NULL,
  "script" TEXT NOT NULL,
  "direction" TEXT NOT NULL DEFAULT 'ltr',
  "supportTier" TEXT NOT NULL DEFAULT 'experimental',
  "uiEnabled" BOOLEAN NOT NULL DEFAULT false,
  "contentEnabled" BOOLEAN NOT NULL DEFAULT true,
  "aiEnabled" BOOLEAN NOT NULL DEFAULT false,
  "fontStack" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "languages_pkey" PRIMARY KEY ("code")
);

CREATE TABLE IF NOT EXISTS "content_language" (
  "id" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "field" TEXT NOT NULL,
  "detectedLang" TEXT NOT NULL,
  "script" TEXT NOT NULL,
  "confidence" DOUBLE PRECISION NOT NULL,
  "isCodeMixed" BOOLEAN NOT NULL DEFAULT false,
  "isRomanised" BOOLEAN NOT NULL DEFAULT false,
  "detectorName" TEXT NOT NULL,
  "detectorVersion" TEXT NOT NULL,
  "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "userConfirmedLang" TEXT,
  CONSTRAINT "content_language_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "content_language_entityType_entityId_field_key" ON "content_language"("entityType", "entityId", "field");
CREATE INDEX IF NOT EXISTS "content_language_detectedLang_idx" ON "content_language"("detectedLang");

CREATE TABLE IF NOT EXISTS "translations" (
  "id" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "field" TEXT NOT NULL,
  "sourceLang" TEXT NOT NULL,
  "targetLang" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "method" TEXT NOT NULL DEFAULT 'machine',
  "engine" TEXT NOT NULL,
  "engineVersion" TEXT NOT NULL,
  "sourceHash" TEXT NOT NULL,
  "qualityScore" DOUBLE PRECISION,
  "status" TEXT NOT NULL DEFAULT 'fresh',
  "reviewedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3),
  CONSTRAINT "translations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "translations_entityType_entityId_field_targetLang_engineVersion_key" ON "translations"("entityType", "entityId", "field", "targetLang", "engineVersion");
CREATE INDEX IF NOT EXISTS "translations_entityType_entityId_status_idx" ON "translations"("entityType", "entityId", "status");

CREATE TABLE IF NOT EXISTS "profile_languages" (
  "id" TEXT NOT NULL,
  "profileId" TEXT NOT NULL,
  "profileType" TEXT NOT NULL,
  "lang" TEXT NOT NULL,
  "proficiency" TEXT NOT NULL DEFAULT 'professional',
  "canReviewTranslations" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "profile_languages_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "profile_languages_profileId_profileType_lang_key" ON "profile_languages"("profileId", "profileType", "lang");
CREATE INDEX IF NOT EXISTS "profile_languages_lang_idx" ON "profile_languages"("lang");

CREATE TABLE IF NOT EXISTS "problem_languages" (
  "id" TEXT NOT NULL,
  "problemId" TEXT NOT NULL,
  "lang" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'primary_community_language',
  "required" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "problem_languages_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "problem_languages_problemId_lang_role_key" ON "problem_languages"("problemId", "lang", "role");
CREATE INDEX IF NOT EXISTS "problem_languages_lang_idx" ON "problem_languages"("lang");

CREATE TABLE IF NOT EXISTS "i18n_strings" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "locale" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft_machine',
  "reviewer" TEXT,
  "sourceTextHash" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "i18n_strings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "i18n_strings_key_locale_key" ON "i18n_strings"("key", "locale");
CREATE INDEX IF NOT EXISTS "i18n_strings_locale_status_idx" ON "i18n_strings"("locale", "status");

CREATE TABLE IF NOT EXISTS "glossary_terms" (
  "id" TEXT NOT NULL,
  "canonicalKey" TEXT NOT NULL,
  "termType" TEXT NOT NULL,
  "translations" JSONB NOT NULL,
  "doNotTranslate" BOOLEAN NOT NULL DEFAULT false,
  "notes" TEXT,
  "status" TEXT NOT NULL DEFAULT 'approved',
  "reviewer" TEXT,
  CONSTRAINT "glossary_terms_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "glossary_terms_canonicalKey_key" ON "glossary_terms"("canonicalKey");
CREATE INDEX IF NOT EXISTS "glossary_terms_termType_idx" ON "glossary_terms"("termType");

CREATE TABLE IF NOT EXISTS "translation_reviews" (
  "id" TEXT NOT NULL,
  "translationId" TEXT NOT NULL,
  "reviewerId" TEXT NOT NULL,
  "adequacy" INTEGER NOT NULL,
  "fluency" INTEGER NOT NULL,
  "errorTypes" TEXT[] NOT NULL DEFAULT '{}',
  "comment" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "translation_reviews_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "translation_reviews_translationId_idx" ON "translation_reviews"("translationId");
ALTER TABLE "translation_reviews"
  ADD CONSTRAINT "translation_reviews_translationId_fkey"
  FOREIGN KEY ("translationId") REFERENCES "translations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
