import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { id, runId } = await routeParams!.params;
  const prob = await prisma.problem.findUnique({ where: { id }, select: { submitterId: true } });
  if (!prob) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
  if (session.role !== "admin" && prob.submitterId !== session.sub) {
    return apiError("FORBIDDEN", "Forbidden", 403, ctx.requestId);
  }
  const resp = await callAssistantAi(`/teams/runs/${runId}`);
  if (!resp.ok) return apiError("NOT_FOUND", "Run not found", resp.status, ctx.requestId);
  return apiSuccess(await resp.json(), ctx.requestId);
});
