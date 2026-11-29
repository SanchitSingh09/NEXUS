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
      description?: string;
      languageCode?: string;
      qaPairs?: Array<{ question_id: string; question_text: string; answer: string; skipped: boolean }>;
      forceReprocess?: boolean;
    } | null;

    if (!body?.description || body.description.trim().length < 10) {
      return apiError("VALIDATION_ERROR", "Original description is required.", 400, ctx.requestId);
    }

    if (body.guidedSessionId) {
      const existing = await prisma.guidedSession.findUnique({ where: { id: body.guidedSessionId } });
      if (!existing) return apiError("NOT_FOUND", "Guided session not found", 404, ctx.requestId);
      if (session.role !== "admin" && existing.userId !== session.sub) {
        return apiError("FORBIDDEN", "You do not own this guided session", 403, ctx.requestId);
      }
    }

    const resp = await fetch(`${AI_URL}/ai/v1/guided/improve`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Token": AI_SECRET,
        "X-Request-ID": ctx.requestId,
      },
      body: JSON.stringify({
        description: body.description,
        language_code: body.languageCode || "en",
        qa_pairs: body.qaPairs || [],
        force_reprocess: Boolean(body.forceReprocess),
      }),
      signal: AbortSignal.timeout(55_000),
    });

    const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    if (!resp.ok || !json) {
      const errObj = json?.error as { code?: string; message?: string } | undefined;
      return apiError(
        errObj?.code || "AI_UNAVAILABLE",
        errObj?.message || "Challenge improvement is temporarily unavailable. Your answers are preserved.",
        resp.status || 502,
        ctx.requestId
      );
    }

    if (body.guidedSessionId) {
      const answersObj: Record<string, string> = {};
      const skipped: string[] = [];
      for (const qa of body.qaPairs || []) {
        if (qa.skipped) skipped.push(qa.question_id);
        else if (qa.answer.trim()) answersObj[qa.question_id] = qa.answer;
      }
      await prisma.guidedSession.update({
        where: { id: body.guidedSessionId },
        data: {
          answers: answersObj,
          skippedQuestionIds: skipped,
          improvedDescription: String(json.improved_description || ""),
          changeSummary: (json.change_summary as object) || [],
          readinessStatus: String(json.readiness_status || ""),
          readinessSummary: String(json.readiness_summary || ""),
        },
      });
    }

    return apiSuccess(json, ctx.requestId);
  },
  { requireCsrf: true }
);
