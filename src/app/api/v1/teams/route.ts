import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const CreateTeamSchema = z
  .object({
    problemId: z.string().uuid(),
    name: z.string().min(2).max(120).trim(),
  })
  .strict();

export const GET = withApiHandler(async (request: NextRequest, ctx) => {
  requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { searchParams } = new URL(request.url);
  const problemId = searchParams.get("problemId") ?? undefined;

  const teams = await prisma.team.findMany({
    where: problemId ? { problemId } : undefined,
    include: { members: true, problem: { select: { id: true, title: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return apiSuccess(teams, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = CreateTeamSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid team data", 400, ctx.requestId, parsed.error.flatten());
    }

    const team = await prisma.team.create({ data: parsed.data });
    return apiSuccess(team, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
