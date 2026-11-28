import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  const baseUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
  const secret = process.env.AI_SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";
  try {
    const res = await fetch(`${baseUrl}/ai/v1/eval/latest`, {
      headers: { "X-Service-Token": secret, "X-Request-ID": ctx.requestId },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return apiError("NOT_FOUND", "No evaluation report available yet", res.status, ctx.requestId);
    }
    const data = await res.json();
    return apiSuccess(data, ctx.requestId);
  } catch {
    return apiError("AI_UNAVAILABLE", "AI service is unavailable", 503, ctx.requestId);
  }
});
