import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { getStorageProvider } from "@/lib/submissions/storage";

export const runtime = "nodejs";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

const AUDIO_RATE_MAX = 15;
const AUDIO_WINDOW_MS = 10 * 60 * 1000;
const audioBuckets = new Map<string, { count: number; resetAt: number }>();

function checkAudioRateLimit(userId: string): boolean {
  const now = Date.now();
  let b = audioBuckets.get(userId);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + AUDIO_WINDOW_MS };
    audioBuckets.set(userId, b);
  }
  b.count += 1;
  return b.count <= AUDIO_RATE_MAX;
}

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    if (!checkAudioRateLimit(session.sub)) {
      return apiError(
        "RATE_LIMITED",
        "Voice transcription rate limit reached. Please wait a few minutes before retrying.",
        429,
        ctx.requestId
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      assetId?: string;
      forceReprocess?: boolean;
    };

    const submission = await prisma.problem.findUnique({
      where: { id },
      include: {
        submissionAssets: {
          where: { inputCategory: "voice" },
          orderBy: { uploadedAt: "desc" },
        },
      },
    });
    if (!submission) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
    if (session.role !== "admin" && submission.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not own this submission", 403, ctx.requestId);
    }

    const targetAsset = body.assetId
      ? submission.submissionAssets.find((a) => a.id === body.assetId)
      : submission.submissionAssets[0];

    if (!targetAsset) {
      return apiError("VALIDATION_ERROR", "Record or upload an audio file before transcribing.", 400, ctx.requestId);
    }

    let audioBuf: Buffer;
    try {
      audioBuf = await getStorageProvider().getObject(targetAsset.storageKey);
    } catch {
      return apiError(
        "STORAGE_ERROR",
        `Could not read audio "${targetAsset.originalFilename}" from storage.`,
        500,
        ctx.requestId
      );
    }

    await prisma.problem.update({
      where: { id },
      data: { processingStatus: "processing" },
    });

    try {
      const resp = await fetch(`${AI_URL}/ai/v1/submissions/transcribe-audio`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": AI_SECRET,
          "X-Request-ID": ctx.requestId,
        },
        body: JSON.stringify({
          submission_id: id,
          asset_id: targetAsset.id,
          filename: targetAsset.originalFilename,
          mime_type: targetAsset.mimeType,
          audio_base64: audioBuf.toString("base64"),
          sha256: targetAsset.sha256,
          force_reprocess: Boolean(body.forceReprocess),
        }),
        signal: AbortSignal.timeout(75_000),
      });

      const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
      if (!resp.ok || !json) {
        const errObj = json?.error as { code?: string; message?: string } | undefined;
        await prisma.problem.update({
          where: { id },
          data: { processingStatus: "failed" },
        });
        await prisma.submissionAsset.update({
          where: { id: targetAsset.id },
          data: {
            processingStatus: "failed",
            processingError: errObj?.message || "Audio transcription failed; original recording preserved.",
          },
        });
        return apiError(
          errObj?.code || "AI_UNAVAILABLE",
          errObj?.message || "Voice transcription service is temporarily unavailable. Your recording is preserved.",
          resp.status || 502,
          ctx.requestId
        );
      }

      const transcription = (json.transcription as Record<string, unknown>) || {};
      const statusStr = String(transcription.transcription_status || "success");
      const readable = String(transcription.readable_transcript || "");
      const verbatim = String(transcription.verbatim_transcript || "");
      const langCode = String(transcription.language_code || "en");
      const nextStatus =
        statusStr === "silent_audio" || statusStr === "failed" || statusStr === "unintelligible"
          ? "failed"
          : "awaiting_user_review";

      await prisma.problem.update({
        where: { id },
        data: {
          extractedText: readable || verbatim || null,
          originalLanguage: langCode !== "unknown" ? langCode : null,
          processingStatus: nextStatus,
        },
      });

      const existingMeta = (targetAsset.mediaMetadata as Record<string, unknown> | null) || {};
      await prisma.submissionAsset.update({
        where: { id: targetAsset.id },
        data: {
          processingStatus: nextStatus,
          processedAt: new Date(),
          processingError:
            nextStatus === "failed"
              ? "Recording was silent or unintelligible; please re-record or upload clearer audio."
              : null,
          mediaMetadata: {
            ...existingMeta,
            durationSeconds: json.duration_seconds ?? null,
            sampleRate: json.sample_rate ?? null,
            channels: json.channels ?? null,
            languageCode: langCode,
            languageName: transcription.language_name ?? null,
            verbatimTranscript: verbatim,
            readableTranscript: readable,
            transcriptionVersion: json.transcription_version ?? "4.0.0",
          } as object,
        },
      });

      return apiSuccess(json, ctx.requestId);
    } catch (err) {
      await prisma.problem.update({
        where: { id },
        data: { processingStatus: "failed" },
      });
      return apiError(
        "AI_SERVICE_ERROR",
        err instanceof Error
          ? `Voice transcription interrupted (${err.message}). Your recording has been preserved.`
          : "Voice transcription interrupted. Your recording has been preserved.",
        502,
        ctx.requestId
      );
    }
  },
  { requireCsrf: true }
);
