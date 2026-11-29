import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    const submission = await prisma.problem.findUnique({
      where: { id },
      select: { id: true, submitterId: true },
    });
    if (!submission) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
    if (session.role !== "admin" && submission.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not own this submission", 403, ctx.requestId);
    }

    const body = (await request.json().catch(() => null)) as {
      transcript?: string;
      languageCode?: string;
    } | null;
    if (!body?.transcript || body.transcript.trim().length < 5) {
      return apiError("VALIDATION_ERROR", "Transcript text is required.", 400, ctx.requestId);
    }

    const resp = await fetch(`${AI_URL}/ai/v1/submissions/improve-voice-description`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Token": AI_SECRET,
        "X-Request-ID": ctx.requestId,
      },
      body: JSON.stringify({
        transcript: body.transcript,
        language_code: body.languageCode || "en",
      }),
      signal: AbortSignal.timeout(50_000),
    });

    const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    if (!resp.ok || !json) {
      const errObj = json?.error as { code?: string; message?: string } | undefined;
      return apiError(
        errObj?.code || "AI_UNAVAILABLE",
        errObj?.message || "Could not organize transcript right now; your original transcript is preserved.",
        resp.status || 502,
        ctx.requestId
      );
    }

    return apiSuccess(json, ctx.requestId);
  },
  { requireCsrf: true }
);
