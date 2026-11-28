import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { id, runId } = await routeParams!.params;

  const problem = await prisma.problem.findUnique({ where: { id }, select: { submitterId: true } });
  if (!problem) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
  if (session.role !== "admin" && problem.submitterId !== session.sub) {
    return apiError("FORBIDDEN", "Access denied", 403, ctx.requestId);
  }

  try {
    const resp = await fetch(`${AI_URL}/ai/v1/match/run/${runId}`, {
      headers: { "X-Service-Secret": AI_SECRET },
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) {
      return apiError("NOT_FOUND", "Match run not found", resp.status, ctx.requestId);
    }
    const data = await resp.json();
    return apiSuccess(data, ctx.requestId);
  } catch {
    const dbRun = await prisma.matchRun.findUnique({ where: { id: runId } });
    if (!dbRun) return apiError("AI_UNAVAILABLE", "AI service unavailable", 503, ctx.requestId);
    return apiSuccess(dbRun, ctx.requestId);
  }
});
