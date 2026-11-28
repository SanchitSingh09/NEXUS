import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (request: NextRequest, ctx) => {
  requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { searchParams } = new URL(request.url);
  const problemId = searchParams.get("problemId") ?? undefined;
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "20"), 100);
  const cursor = searchParams.get("cursor") ?? undefined;

  const where: { problemId?: string; profileId?: string } = {};
  if (problemId) {
    where.problemId = problemId;
    const problem = await prisma.problem.findUnique({ where: { id: problemId } });
    if (!problem) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
    if (
      ctx.session!.role === "citizen" &&
      problem.submitterId !== ctx.session!.sub
    ) {
      return apiError("FORBIDDEN", "You can only view matches for your own problems", 403, ctx.requestId);
    }
  } else if (ctx.session!.role === "researcher") {
    const rp = await prisma.researcherProfile.findUnique({ where: { userId: ctx.session!.sub } });
    if (rp) where.profileId = rp.id;
  } else if (ctx.session!.role === "expert") {
    const ep = await prisma.expertProfile.findUnique({ where: { userId: ctx.session!.sub } });
    if (ep) where.profileId = ep.id;
  } else if (ctx.session!.role === "citizen") {
    const myProblems = await prisma.problem.findMany({
      where: { submitterId: ctx.session!.sub },
      select: { id: true },
    });
    const ids = myProblems.map((p) => p.id);
    const items = await prisma.match.findMany({
      where: { problemId: { in: ids } },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [{ score: "desc" }, { id: "asc" }],
      include: { problem: { select: { id: true, title: true, status: true } } },
    });
    const hasMore = items.length > limit;
    const data = hasMore ? items.slice(0, -1) : items;
    const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : undefined;
    return apiSuccess(data, ctx.requestId, 200, { limit, nextCursor, hasMore });
  }

  const items = await prisma.match.findMany({
    where,
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: [{ score: "desc" }, { id: "asc" }],
    include: { problem: { select: { id: true, title: true, status: true } } },
  });

  const hasMore = items.length > limit;
  const data = hasMore ? items.slice(0, -1) : items;
  const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : undefined;

  return apiSuccess(data, ctx.requestId, 200, { limit, nextCursor, hasMore });
});
