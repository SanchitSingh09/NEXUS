import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireVerified(ctx.session);
    const body = (await request.json().catch(() => null)) as {
      guidedSessionId?: string | null;
      submissionId?: string | null;
      description?: string;
      languageCode?: string;
      previousQa?: Array<{ question_id: string; question_text: string; answer: string; skipped: boolean }>;
      roundNumber?: number;
      forceReprocess?: boolean;
    } | null;

    if (!body?.description || body.description.trim().length < 10) {
      return apiError("VALIDATION_ERROR", "Please enter at least 10 characters before requesting AI guidance.", 400, ctx.requestId);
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

    const resp = await fetch(`${AI_URL}/ai/v1/guided/assess`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Token": AI_SECRET,
        "X-Request-ID": ctx.requestId,
      },
      body: JSON.stringify({
        submission_id: body.submissionId || null,
        description: body.description,
        language_code: body.languageCode || "en",
        previous_qa: body.previousQa || [],
        round_number: body.roundNumber || 1,
        force_reprocess: Boolean(body.forceReprocess),
      }),
      signal: AbortSignal.timeout(55_000),
    });

    const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    if (!resp.ok || !json) {
      const errObj = json?.error as { code?: string; message?: string } | undefined;
      return apiError(
        errObj?.code || "AI_UNAVAILABLE",
        errObj?.message || "Guided assessment is temporarily unavailable. Your description is preserved.",
        resp.status || 502,
        ctx.requestId
      );
    }

    const meta = (json.meta as Record<string, unknown> | undefined) || {};
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    let guidedSessionId = body.guidedSessionId || null;
    if (guidedSessionId) {
      const existing = await prisma.guidedSession.findUnique({ where: { id: guidedSessionId } });
      if (!existing || (session.role !== "admin" && existing.userId !== session.sub)) {
        return apiError("FORBIDDEN", "You do not own this guided session", 403, ctx.requestId);
      }
      await prisma.guidedSession.update({
        where: { id: guidedSessionId },
        data: {
          assessmentStatus: String(json.assessment_status || ""),
          assessmentSummary: String(json.assessment_summary || ""),
          questions: (json.questions as object) || [],
          roundCount: body.roundNumber || 1,
          modelVersion: typeof meta.model === "string" ? meta.model : null,
          promptVersion: typeof meta.prompt_version === "string" ? meta.prompt_version : null,
          expiresAt,
        },
      });
    } else {
      const created = await prisma.guidedSession.create({
        data: {
          problemId: body.submissionId || null,
          userId: session.sub,
          originalDescription: body.description,
          contentFingerprint: String(json.content_fingerprint || ""),
          languageCode: body.languageCode || "en",
          assessmentStatus: String(json.assessment_status || ""),
          assessmentSummary: String(json.assessment_summary || ""),
          questions: (json.questions as object) || [],
          roundCount: body.roundNumber || 1,
          modelVersion: typeof meta.model === "string" ? meta.model : null,
          promptVersion: typeof meta.prompt_version === "string" ? meta.prompt_version : null,
          expiresAt,
        },
      });
      guidedSessionId = created.id;
    }

    return apiSuccess({ ...json, guided_session_id: guidedSessionId }, ctx.requestId);
  },
  { requireCsrf: true }
);
