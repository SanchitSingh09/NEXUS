import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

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
  const problemId = searchParams.get("problemId") ?? undefined;

  const where = {
    ...(problemId ? { problemId } : {}),
    ...(session.role !== "admin" ? { createdBy: session.sub } : {}),
  };

  const items = await prisma.shortlist.findMany({
    where,
    include: { items: true },
    orderBy: { createdAt: "desc" },
  });

  return apiSuccess(items, ctx.requestId);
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
