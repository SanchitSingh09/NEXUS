import crypto from "node:crypto";
import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { getStorageProvider } from "@/lib/submissions/storage";
import { getAudioLimits, getDocumentLimits, InputMethod, validateUploadedFile } from "@/lib/submissions/types";

export const runtime = "nodejs";

const UPLOAD_RATE_MAX = 30;
const UPLOAD_RATE_WINDOW_MS = 10 * 60 * 1000;
const uploadBuckets = new Map<string, { count: number; resetAt: number }>();

function checkUploadRateLimit(userId: string): boolean {
  const now = Date.now();
  let bucket = uploadBuckets.get(userId);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + UPLOAD_RATE_WINDOW_MS };
    uploadBuckets.set(userId, bucket);
  }
  bucket.count += 1;
  return bucket.count <= UPLOAD_RATE_MAX;
}

const ASSET_PUBLIC_SELECT = {
  id: true,
  problemId: true,
  originalFilename: true,
  mimeType: true,
  extension: true,
  sizeBytes: true,
  sha256: true,
  inputCategory: true,
  uploadStatus: true,
  processingStatus: true,
  processingError: true,
  pageCount: true,
  mediaMetadata: true,
  uploadedAt: true,
  processedAt: true,
} as const;

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireVerified(ctx.session);
  const { id } = await routeParams!.params;

  const submission = await prisma.problem.findUnique({
    where: { id },
    select: { id: true, submitterId: true },
  });
  if (!submission) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
  if (session.role !== "admin" && submission.submitterId !== session.sub) {
    return apiError("FORBIDDEN", "You do not have access to these attachments", 403, ctx.requestId);
  }

  const assets = await prisma.submissionAsset.findMany({
    where: { problemId: id },
    orderBy: { uploadedAt: "desc" },
    select: ASSET_PUBLIC_SELECT,
  });
  return apiSuccess(assets, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    if (!checkUploadRateLimit(session.sub)) {
      return apiError("RATE_LIMITED", "Upload rate limit exceeded. Please wait before uploading more files.", 429, ctx.requestId);
    }

    const submission = await prisma.problem.findUnique({
      where: { id },
      select: { id: true, submitterId: true },
    });
    if (!submission) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
    if (session.role !== "admin" && submission.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not own this submission", 403, ctx.requestId);
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return apiError("VALIDATION_ERROR", "Expected multipart/form-data body", 400, ctx.requestId);
    }

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      return apiError("VALIDATION_ERROR", "Missing file field in upload", 400, ctx.requestId);
    }

    const catRaw = formData.get("inputCategory");
    const requestedCategory =
      typeof catRaw === "string" && ["image", "document", "voice"].includes(catRaw)
        ? (catRaw as Exclude<InputMethod, "text">)
        : undefined;

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const validation = validateUploadedFile(buffer, fileEntry.type || "application/octet-stream", fileEntry.name, requestedCategory);
    if (!validation.ok) {
      const status = validation.code === "FILE_TOO_LARGE" ? 413 : 400;
      return apiError(validation.code, validation.message, status, ctx.requestId);
    }

    const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
    const idempotencyKey = request.headers.get("x-idempotency-key") || undefined;

    // Prevent duplicate asset records on retries or identical file re-uploads
    const existingDup = await prisma.submissionAsset.findUnique({
      where: { problemId_sha256: { problemId: id, sha256 } },
      select: ASSET_PUBLIC_SELECT,
    });
    if (existingDup) {
      return apiSuccess({ ...existingDup, deduplicated: true }, ctx.requestId, 200);
    }

    const maxImages = Math.max(1, Number(process.env.SUBMISSION_MAX_IMAGES || 5));
    if (validation.category === "image") {
      const existingCount = await prisma.submissionAsset.count({
        where: { problemId: id, inputCategory: "image" },
      });
      if (existingCount >= maxImages) {
        return apiError(
          "MAX_PAGES_EXCEEDED",
          `Maximum ${maxImages} handwritten image pages allowed per submission.`,
          400,
          ctx.requestId
        );
      }
    }

    if (validation.category === "document") {
      const limits = getDocumentLimits();
      const existingDocs = await prisma.submissionAsset.findMany({
        where: { problemId: id, inputCategory: "document" },
        select: { sizeBytes: true },
      });
      if (existingDocs.length >= limits.maxDocuments) {
        return apiError(
          "MAX_DOCUMENTS_EXCEEDED",
          `Maximum ${limits.maxDocuments} documents allowed per submission.`,
          400,
          ctx.requestId
        );
      }
      const totalBytes = existingDocs.reduce((acc, d) => acc + d.sizeBytes, 0) + buffer.length;
      if (totalBytes > limits.maxTotalBytes) {
        return apiError(
          "TOTAL_SIZE_EXCEEDED",
          `Total uploaded document size exceeds ${Math.round(limits.maxTotalBytes / (1024 * 1024))} MB limit.`,
          413,
          ctx.requestId
        );
      }
    }

    if (validation.category === "voice") {
      const audioLimits = getAudioLimits();
      const existingVoiceCount = await prisma.submissionAsset.count({
        where: { problemId: id, inputCategory: "voice" },
      });
      if (existingVoiceCount >= audioLimits.maxAudioAttachments) {
        return apiError(
          "MAX_AUDIO_EXCEEDED",
          `Maximum ${audioLimits.maxAudioAttachments} voice recordings allowed per submission.`,
          400,
          ctx.requestId
        );
      }
    }

    const assetId = crypto.randomUUID();
    const storageKey = `${id}/${assetId}.${validation.ext}`;
    const storage = getStorageProvider();

    try {
      await storage.putObject(storageKey, buffer);
    } catch {
      return apiError("STORAGE_ERROR", "Failed to persist uploaded file safely.", 500, ctx.requestId);
    }

    try {
      const currentTotal = await prisma.submissionAsset.count({ where: { problemId: id } });
      const created = await prisma.submissionAsset.create({
        data: {
          id: assetId,
          problemId: id,
          ownerId: session.sub,
          originalFilename: validation.sanitizedName,
          storageKey,
          mimeType: validation.mime,
          extension: validation.ext,
          sizeBytes: buffer.length,
          sha256,
          idempotencyKey,
          inputCategory: validation.category,
          uploadStatus: "uploaded",
          processingStatus: "uploaded",
          pageCount: currentTotal + 1,
          mediaMetadata: { pageOrder: currentTotal + 1, rotationDeg: 0 },
        },
        select: ASSET_PUBLIC_SELECT,
      });

      await prisma.problem.update({
        where: { id },
        data: { processingStatus: "uploaded" },
      });

      return apiSuccess(created, ctx.requestId, 201);
    } catch {
      await storage.deleteObject(storageKey).catch(() => {});
      return apiError("DATABASE_ERROR", "Failed to record attachment metadata.", 500, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
