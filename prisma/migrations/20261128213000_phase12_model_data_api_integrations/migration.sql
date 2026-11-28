-- AlterTable
ALTER TABLE "ai_requests" ADD COLUMN     "cacheHit" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "callId" TEXT,
ADD COLUMN     "costEstimate" DOUBLE PRECISION,
ADD COLUMN     "errorCode" TEXT,
ADD COLUMN     "modelRegistryId" TEXT,
ADD COLUMN     "promptVersionId" TEXT,
ADD COLUMN     "requestId" TEXT,
ADD COLUMN     "routeArm" TEXT,
ADD COLUMN     "task" TEXT,
ADD COLUMN     "timeToFirstTokenMs" INTEGER,
ADD COLUMN     "traceId" TEXT,
ADD COLUMN     "userHash" TEXT;

-- AlterTable
ALTER TABLE "expert_profiles" ADD COLUMN     "geoPrecision" TEXT,
ADD COLUMN     "geoSource" TEXT,
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "i18n_strings" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "institutions" ADD COLUMN     "geoPrecision" TEXT,
ADD COLUMN     "geoSource" TEXT,
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "languages" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "problems" ADD COLUMN     "geoPrecision" TEXT,
ADD COLUMN     "geoSource" TEXT,
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "researcher_profiles" ADD COLUMN     "geoPrecision" TEXT,
ADD COLUMN     "geoSource" TEXT,
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "translation_reviews" ALTER COLUMN "errorTypes" DROP DEFAULT;

-- CreateTable
CREATE TABLE "model_registry" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "revision" TEXT,
    "versionLabel" TEXT NOT NULL,
    "parameters" TEXT,
    "contextLength" INTEGER,
    "embeddingDim" INTEGER,
    "languages" TEXT[],
    "modalities" TEXT[],
    "licence" TEXT NOT NULL,
    "licenceRestrictions" TEXT,
    "sourceUrl" TEXT,
    "checksum" TEXT NOT NULL,
    "quantization" TEXT NOT NULL DEFAULT 'none',
    "hardwareRequirements" JSONB,
    "costModel" JSONB,
    "rateLimits" JSONB,
    "dataPolicy" JSONB,
    "status" TEXT NOT NULL DEFAULT 'active',
    "approvedBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "model_registry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_routes" (
    "id" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "primaryModelId" TEXT NOT NULL,
    "fallbackChain" TEXT[],
    "params" JSONB,
    "promptVersion" TEXT,
    "canaryPercent" INTEGER NOT NULL DEFAULT 0,
    "canaryModelId" TEXT,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "setBy" TEXT,

    CONSTRAINT "task_routes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "model_usage_daily" (
    "id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "requests" INTEGER NOT NULL DEFAULT 0,
    "tokensIn" INTEGER NOT NULL DEFAULT 0,
    "tokensOut" INTEGER NOT NULL DEFAULT 0,
    "audioSeconds" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "costEstimate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "p50Ms" INTEGER NOT NULL DEFAULT 0,
    "p95Ms" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "model_usage_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prompt_versions" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "templateHash" TEXT NOT NULL,
    "schemaRef" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'active',
    "evalRunId" TEXT,
    "notes" TEXT,

    CONSTRAINT "prompt_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_artifacts" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT,
    "dependsOn" JSONB,
    "releaseNotes" TEXT,

    CONSTRAINT "ai_artifacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extractions" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "structure" JSONB NOT NULL,
    "modelId" TEXT,
    "promptVersionId" TEXT,
    "repaired" BOOLEAN NOT NULL DEFAULT false,
    "flags" JSONB,
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "extractions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_files" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "originalNameHash" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "scanStatus" TEXT NOT NULL DEFAULT 'pending',
    "ocrStatus" TEXT NOT NULL DEFAULT 'pending',
    "extractedTextRef" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'private',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "content_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_sources" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "licence" TEXT NOT NULL,
    "rateLimit" TEXT,
    "attribution" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "external_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_records" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "payloadHash" TEXT NOT NULL,
    "licence" TEXT NOT NULL,
    "attributionText" TEXT NOT NULL,
    "retrievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "etag" TEXT,
    "status" TEXT NOT NULL DEFAULT 'linked',

    CONSTRAINT "external_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_jobs" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "params" JSONB,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "counters" JSONB,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entity_links" (
    "id" TEXT NOT NULL,
    "internalProfileId" TEXT NOT NULL,
    "externalSource" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "linkStatus" TEXT NOT NULL DEFAULT 'suggested',
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "confirmedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "entity_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "geocode_cache" (
    "id" TEXT NOT NULL,
    "queryHash" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "provider" TEXT NOT NULL,
    "retrievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "geocode_cache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications_outbox" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'en',
    "payload" JSONB,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "providerMessageId" TEXT,
    "sendAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "quietHours" JSONB,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_identities" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "externalIdHash" TEXT NOT NULL,
    "encryptedExtId" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "locale" TEXT NOT NULL DEFAULT 'en',
    "consentAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "channel_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendar_events" (
    "id" TEXT NOT NULL,
    "teamId" TEXT,
    "organiserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "locationOrLink" TEXT,
    "icsUid" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CONFIRMED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "calendar_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "durationMs" INTEGER NOT NULL,
    "language" TEXT NOT NULL,
    "engine" TEXT NOT NULL,
    "werFlag" BOOLEAN,

    CONSTRAINT "voice_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "graph_nodes" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "refId" TEXT NOT NULL,
    "props" JSONB,

    CONSTRAINT "graph_nodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "graph_edges" (
    "id" TEXT NOT NULL,
    "src" TEXT NOT NULL,
    "dst" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "props" JSONB,
    "source" TEXT NOT NULL,

    CONSTRAINT "graph_edges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_keys" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "scopes" TEXT[],
    "dailyQuota" INTEGER NOT NULL DEFAULT 1000,
    "isSandbox" BOOLEAN NOT NULL DEFAULT false,
    "ownerId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhooks" (
    "id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "events" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "ownerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhooks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_deliveries" (
    "id" TEXT NOT NULL,
    "webhookId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "responseCode" INTEGER,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "indicator_values" (
    "id" TEXT NOT NULL,
    "indicator" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "licence" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "indicator_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deletion_ledger" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "stores" TEXT[],
    "reason" TEXT,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deletion_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "model_registry_kind_status_idx" ON "model_registry"("kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "model_registry_provider_modelId_versionLabel_key" ON "model_registry"("provider", "modelId", "versionLabel");

-- CreateIndex
CREATE UNIQUE INDEX "task_routes_task_key" ON "task_routes"("task");

-- CreateIndex
CREATE INDEX "model_usage_daily_date_idx" ON "model_usage_daily"("date");

-- CreateIndex
CREATE UNIQUE INDEX "model_usage_daily_date_modelId_task_key" ON "model_usage_daily"("date", "modelId", "task");

-- CreateIndex
CREATE INDEX "prompt_versions_task_status_idx" ON "prompt_versions"("task", "status");

-- CreateIndex
CREATE UNIQUE INDEX "prompt_versions_name_version_key" ON "prompt_versions"("name", "version");

-- CreateIndex
CREATE INDEX "ai_artifacts_kind_idx" ON "ai_artifacts"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "ai_artifacts_kind_name_version_key" ON "ai_artifacts"("kind", "name", "version");

-- CreateIndex
CREATE INDEX "extractions_problemId_isCurrent_idx" ON "extractions"("problemId", "isCurrent");

-- CreateIndex
CREATE UNIQUE INDEX "content_files_objectKey_key" ON "content_files"("objectKey");

-- CreateIndex
CREATE INDEX "content_files_ownerId_idx" ON "content_files"("ownerId");

-- CreateIndex
CREATE INDEX "content_files_entityType_entityId_idx" ON "content_files"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "external_sources_name_key" ON "external_sources"("name");

-- CreateIndex
CREATE INDEX "external_records_entityType_entityId_idx" ON "external_records"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "external_records_status_idx" ON "external_records"("status");

-- CreateIndex
CREATE UNIQUE INDEX "external_records_source_externalId_entityType_key" ON "external_records"("source", "externalId", "entityType");

-- CreateIndex
CREATE INDEX "import_jobs_source_status_idx" ON "import_jobs"("source", "status");

-- CreateIndex
CREATE INDEX "entity_links_internalProfileId_linkStatus_idx" ON "entity_links"("internalProfileId", "linkStatus");

-- CreateIndex
CREATE UNIQUE INDEX "entity_links_internalProfileId_externalSource_externalId_key" ON "entity_links"("internalProfileId", "externalSource", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "geocode_cache_queryHash_key" ON "geocode_cache"("queryHash");

-- CreateIndex
CREATE INDEX "geocode_cache_retrievedAt_idx" ON "geocode_cache"("retrievedAt");

-- CreateIndex
CREATE INDEX "notifications_outbox_status_sendAfter_idx" ON "notifications_outbox"("status", "sendAfter");

-- CreateIndex
CREATE INDEX "notifications_outbox_userId_idx" ON "notifications_outbox"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_userId_channel_eventType_key" ON "notification_preferences"("userId", "channel", "eventType");

-- CreateIndex
CREATE INDEX "channel_identities_userId_idx" ON "channel_identities"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "channel_identities_channel_externalIdHash_key" ON "channel_identities"("channel", "externalIdHash");

-- CreateIndex
CREATE UNIQUE INDEX "calendar_events_icsUid_key" ON "calendar_events"("icsUid");

-- CreateIndex
CREATE INDEX "calendar_events_organiserId_idx" ON "calendar_events"("organiserId");

-- CreateIndex
CREATE INDEX "calendar_events_teamId_idx" ON "calendar_events"("teamId");

-- CreateIndex
CREATE INDEX "voice_sessions_userId_idx" ON "voice_sessions"("userId");

-- CreateIndex
CREATE INDEX "graph_nodes_type_idx" ON "graph_nodes"("type");

-- CreateIndex
CREATE UNIQUE INDEX "graph_nodes_type_refId_key" ON "graph_nodes"("type", "refId");

-- CreateIndex
CREATE INDEX "graph_edges_src_type_idx" ON "graph_edges"("src", "type");

-- CreateIndex
CREATE INDEX "graph_edges_dst_type_idx" ON "graph_edges"("dst", "type");

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_prefix_key" ON "api_keys"("prefix");

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_keyHash_key" ON "api_keys"("keyHash");

-- CreateIndex
CREATE INDEX "webhook_deliveries_webhookId_status_idx" ON "webhook_deliveries"("webhookId", "status");

-- CreateIndex
CREATE INDEX "indicator_values_region_idx" ON "indicator_values"("region");

-- CreateIndex
CREATE UNIQUE INDEX "indicator_values_indicator_region_year_source_key" ON "indicator_values"("indicator", "region", "year", "source");

-- CreateIndex
CREATE INDEX "deletion_ledger_entityType_entityId_idx" ON "deletion_ledger"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "ai_requests_callId_key" ON "ai_requests"("callId");

-- CreateIndex
CREATE INDEX "ai_requests_task_idx" ON "ai_requests"("task");

-- CreateIndex
CREATE INDEX "ai_requests_traceId_idx" ON "ai_requests"("traceId");

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_webhookId_fkey" FOREIGN KEY ("webhookId") REFERENCES "webhooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "translations_entityType_entityId_field_targetLang_engineVersion" RENAME TO "translations_entityType_entityId_field_targetLang_engineVer_key";

