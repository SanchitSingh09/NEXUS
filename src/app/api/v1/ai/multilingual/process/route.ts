import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

const ML_RATE_MAX = 20;
const ML_WINDOW_MS = 10 * 60 * 1000;
const mlBuckets = new Map<string, { count: number; resetAt: number }>();

function checkMlRateLimit(userId: string): boolean {
  const now = Date.now();
  let b = mlBuckets.get(userId);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + ML_WINDOW_MS };
    mlBuckets.set(userId, b);
  }
  b.count += 1;
  return b.count <= ML_RATE_MAX;
}

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireVerified(ctx.session);
    if (!checkMlRateLimit(session.sub)) {
      return apiError("RATE_LIMITED", "Multilingual processing rate limit reached. Please wait briefly.", 429, ctx.requestId);
    }

    const body = (await request.json().catch(() => null)) as {
      sourceText?: string;
      expectedLanguage?: string;
      targetDisplayLanguage?: string;
      canonicalLanguage?: string;
      submissionId?: string | null;
      forceReprocess?: boolean;
    } | null;

    if (!body?.sourceText || body.sourceText.trim().length === 0) {
      return apiError("VALIDATION_ERROR", "Source text is required.", 400, ctx.requestId);
    }

    if (body.submissionId) {
      const sub = await prisma.problem.findUnique({
        where: { id: body.submissionId },
        select: { id: true, submitterId: true },
      });
      if (!sub) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
      if (session.role !== "admin" && sub.submitterId !== session.sub) {
        return apiError("FORBIDDEN", "You do not own this submission", 403, ctx.requestId);
      }
    }

    const resp = await fetch(`${AI_URL}/ai/v1/multilingual/process`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Token": AI_SECRET,
        "X-Request-ID": ctx.requestId,
      },
      body: JSON.stringify({
        source_text: body.sourceText,
        expected_language: body.expectedLanguage || "auto",
        target_display_language: body.targetDisplayLanguage || "en",
        canonical_language: body.canonicalLanguage || "en",
        submission_id: body.submissionId || null,
        force_reprocess: Boolean(body.forceReprocess),
      }),
      signal: AbortSignal.timeout(60_000),
    });

    const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    if (!resp.ok || !json) {
      return apiError(
        "AI_UNAVAILABLE",
        "Multilingual processing is temporarily unavailable. Your original text is preserved.",
        resp.status || 502,
        ctx.requestId
      );
    }

    if (body.submissionId) {
      const det = (json.language_detection as Record<string, unknown> | undefined) || {};
      const detectedLang = String(det.detected_language_code || "en");
      const canonicalText = typeof json.canonical_text === "string" ? json.canonical_text : null;

      await prisma.problem.update({
        where: { id: body.submissionId },
        data: {
          originalText: body.sourceText,
          originalLanguage: detectedLang !== "unknown" ? detectedLang : null,
          normalizedText: canonicalText,
          outputLanguage: body.targetDisplayLanguage || "en",
        },
      });

      if (detectedLang && detectedLang !== "unknown") {
        await prisma.problemLanguage
          .upsert({
            where: {
              problemId_lang_role: {
                problemId: body.submissionId,
                lang: detectedLang,
                role: "primary_community_language",
              },
            },
            update: {},
            create: {
              problemId: body.submissionId,
              lang: detectedLang,
              role: "primary_community_language",
            },
          })
          .catch(() => {});
      }
    }

    return apiSuccess(json, ctx.requestId);
  },
  { requireCsrf: true }
);
