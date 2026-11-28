import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  requireRole(ctx.session, ["admin"]);
  const { runId } = await routeParams!.params;

  const run = await prisma.matchRun.findUnique({
    where: { id: runId },
    include: { problem: { select: { id: true, title: true } } },
  });
  if (!run) return apiError("NOT_FOUND", "Match run not found", 404, ctx.requestId);

  return apiSuccess(run, ctx.requestId);
});
