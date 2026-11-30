import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { getChallengeShortlistEnriched } from "@/lib/research/shortlist-service";

export const runtime = "nodejs";

const CreateShortlistSchema = z
  .object({
    problemId: z.string().uuid(),
    name: z.string().min(2).max(120).trim(),
  })
  .strict();

export const GET = withApiHandler(async (request: NextRequest, ctx) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { searchParams } = new URL(request.url);
  const problemId = searchParams.get("problemId");

  if (problemId) {
    try {
      const enriched = await getChallengeShortlistEnriched(problemId, session.sub, session.role);
      return apiSuccess(enriched, ctx.requestId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error fetching shortlist";
      if (msg.includes("PROBLEM_NOT_FOUND")) {
        return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
      }
      if (msg.includes("ACCESS_DENIED")) {
        return apiError("FORBIDDEN", msg, 403, ctx.requestId);
      }
      return apiError("INTERNAL_ERROR", msg, 500, ctx.requestId);
    }
  }

  const where = {
    ...(session.role !== "admin" ? { createdBy: session.sub } : {}),
  };

  const lists = await prisma.shortlist.findMany({
    where,
    include: {
      problem: { select: { id: true, title: true, status: true } },
      _count: { select: { items: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return apiSuccess(lists, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = CreateShortlistSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid shortlist data", 400, ctx.requestId, parsed.error.flatten());
    }

    const created = await prisma.shortlist.create({
      data: { ...parsed.data, createdBy: session.sub },
    });
    return apiSuccess(created, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
