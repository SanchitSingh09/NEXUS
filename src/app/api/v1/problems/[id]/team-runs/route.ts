import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { id } = await routeParams!.params;
  const prob = await prisma.problem.findUnique({ where: { id }, select: { submitterId: true } });
  if (!prob) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
  if (session.role !== "admin" && prob.submitterId !== session.sub) {
    return apiError("FORBIDDEN", "Owner or admin only", 403, ctx.requestId);
  }
  const proposals = await prisma.teamProposal.findMany({
    where: { problemId: id },
    orderBy: { version: "desc" },
    take: 5,
  });
  return apiSuccess({ proposals }, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { id } = await routeParams!.params;
    const prob = await prisma.problem.findUnique({ where: { id }, select: { submitterId: true } });
    if (!prob) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
    if (session.role !== "admin" && prob.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "Owner or admin only", 403, ctx.requestId);
    }

    if (session.role !== "admin") {
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const [pCnt, uCnt] = await Promise.all([
        prisma.teamRun.count({ where: { problemId: id, startedAt: { gte: oneDayAgo } } }),
        prisma.teamRun.count({ where: { requestedBy: session.sub, startedAt: { gte: oneDayAgo } } }),
      ]);
      if (pCnt >= 3 || uCnt >= 10) {
        return apiError("RATE_LIMITED", "Daily team run limit reached (3/problem, 10/user)", 429, ctx.requestId);
      }
    }

    const body = await request.json().catch(() => ({}));
    try {
      const resp = await callAssistantAi("/teams/runs", {
        method: "POST",
        body: {
          problem_id: id,
          requested_by: session.sub,
          constraints: body.constraints ?? {},
          strategy: body.strategy ?? undefined,
          sub_problems: body.sub_problems ?? undefined,
        },
      });
      if (!resp.ok) return apiError("AI_UNAVAILABLE", "Team builder unavailable", 503, ctx.requestId);
      const d = await resp.json();
      return apiSuccess(
        {
          team_run_id: d.team_run_id,
          stream_url: `/api/v1/problems/${id}/team-runs/${d.team_run_id}/stream`,
          poll_url: `/api/v1/problems/${id}/team-runs/${d.team_run_id}`,
        },
        ctx.requestId,
        202
      );
    } catch {
      return apiError("AI_UNAVAILABLE", "Team builder service unavailable", 503, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
