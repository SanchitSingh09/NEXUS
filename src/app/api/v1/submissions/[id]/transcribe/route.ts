import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { getStorageProvider } from "@/lib/submissions/storage";

export const runtime = "nodejs";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

const TRANSCRIBE_RATE_MAX = 15;
const TRANSCRIBE_WINDOW_MS = 10 * 60 * 1000;
const transcribeBuckets = new Map<string, { count: number; resetAt: number }>();

function checkTranscribeRateLimit(userId: string): boolean {
  const now = Date.now();
  let b = transcribeBuckets.get(userId);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + TRANSCRIBE_WINDOW_MS };
    transcribeBuckets.set(userId, b);
  }
  b.count += 1;
  return b.count <= TRANSCRIBE_RATE_MAX;
}

export const POST = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    if (!checkTranscribeRateLimit(session.sub)) {
      return apiError(
        "RATE_LIMITED",
        "Transcription rate limit reached. Please wait a few minutes before reprocessing.",
        429,
        ctx.requestId
      );
    }

    const submission = await prisma.problem.findUnique({
      where: { id },
      include: {
        submissionAssets: {
          where: { inputCategory: "image" },
          orderBy: { uploadedAt: "asc" },
        },
      },
    });
    if (!submission) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
    if (session.role !== "admin" && submission.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not own this submission", 403, ctx.requestId);
    }
    if (submission.submissionAssets.length === 0) {
      return apiError("VALIDATION_ERROR", "Upload at least one handwritten image before extracting text.", 400, ctx.requestId);
    }

    const sortedAssets = [...submission.submissionAssets].sort((a, b) => {
      const ao = Number((a.mediaMetadata as Record<string, unknown> | null)?.pageOrder ?? a.pageCount ?? 999);
      const bo = Number((b.mediaMetadata as Record<string, unknown> | null)?.pageOrder ?? b.pageCount ?? 999);
      return ao - bo;
    });

    const storage = getStorageProvider();
    const pagesPayload: Array<{
      asset_id: string;
      page_number: number;
      image_base64: string;
      mime_type: string;
      rotation_deg: number;
    }> = [];

    for (let i = 0; i < sortedAssets.length; i++) {
      const asset = sortedAssets[i];
      try {
        const buf = await storage.getObject(asset.storageKey);
        const rot = Number((asset.mediaMetadata as Record<string, unknown> | null)?.rotationDeg ?? 0);
        pagesPayload.push({
          asset_id: asset.id,
          page_number: i + 1,
          image_base64: buf.toString("base64"),
          mime_type: asset.mimeType,
          rotation_deg: rot,
        });
      } catch {
        return apiError("STORAGE_ERROR", `Could not read image "${asset.originalFilename}" from storage.`, 500, ctx.requestId);
      }
    }

    await prisma.problem.update({
      where: { id },
      data: { processingStatus: "processing" },
    });

    try {
      const resp = await fetch(`${AI_URL}/ai/v1/submissions/transcribe-images`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": AI_SECRET,
          "X-Request-ID": ctx.requestId,
        },
        body: JSON.stringify({ submission_id: id, pages: pagesPayload }),
        signal: AbortSignal.timeout(65_000),
      });

      const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
      if (!resp.ok) {
        const errObj = json?.error as { code?: string; message?: string } | undefined;
        await prisma.problem.update({
          where: { id },
          data: { processingStatus: "failed" },
        });
        return apiError(
          errObj?.code || "AI_UNAVAILABLE",
          errObj?.message || "Handwriting transcription service is temporarily unavailable. Your uploaded images have been preserved.",
          resp.status,
          ctx.requestId
        );
      }

      const transcription = json?.transcription as {
        extraction_status?: string;
        combined_transcription?: string;
        language_detected?: string;
      } | undefined;

      const extractedText = transcription?.combined_transcription || "";
      const nextStatus =
        transcription?.extraction_status === "unreadable_image" ? "failed" : "awaiting_user_review";

      await prisma.problem.update({
        where: { id },
        data: {
          extractedText,
          originalLanguage: transcription?.language_detected || null,
          processingStatus: nextStatus,
        },
      });

      await Promise.all(
        sortedAssets.map((a) =>
          prisma.submissionAsset.update({
            where: { id: a.id },
            data: {
              processingStatus: nextStatus,
              processedAt: new Date(),
              processingError:
                nextStatus === "failed" ? "Handwriting could not be read reliably; please upload a clearer image." : null,
            },
          })
        )
      );

      return apiSuccess(json, ctx.requestId);
    } catch {
      await prisma.problem.update({
        where: { id },
        data: { processingStatus: "failed" },
      });
      return apiError(
        "AI_UNAVAILABLE",
        "Handwriting transcription timed out or is temporarily unavailable. Your uploaded images are preserved.",
        503,
        ctx.requestId
      );
    }
  },
  { requireCsrf: true }
);
