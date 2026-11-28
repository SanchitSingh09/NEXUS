import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const CreateProjectSchema = z
  .object({
    title: z.string().min(5).max(200).trim(),
    summary: z.string().min(20).max(2000).trim(),
    outcome: z.string().max(1000).optional(),
    year: z.number().int().min(1980).max(2030),
    domain: z.string().max(100).optional(),
    status: z.enum(["completed", "ongoing"]).default("completed"),
  })
  .strict();

export const GET = withApiHandler(async (request: NextRequest, ctx) => {
  const { searchParams } = new URL(request.url);
  const ownerProfileId = searchParams.get("ownerProfileId") ?? undefined;
  const domain = searchParams.get("domain") ?? undefined;
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "20"), 100);
  const cursor = searchParams.get("cursor") ?? undefined;

  const items = await prisma.project.findMany({
    where: {
      ...(ownerProfileId ? { ownerProfileId } : {}),
      ...(domain ? { domain } : {}),
    },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: [{ year: "desc" }, { id: "asc" }],
  });

  const hasMore = items.length > limit;
  const data = hasMore ? items.slice(0, -1) : items;
  const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : undefined;

  return apiSuccess(data, ctx.requestId, 200, { limit, nextCursor, hasMore });
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["researcher", "expert", "admin"]);

    let ownerProfileId: string | undefined;
    let ownerType: "researcher" | "expert" = "researcher";

    if (session.role === "expert") {
      const ep = await prisma.expertProfile.findUnique({ where: { userId: session.sub } });
      ownerProfileId = ep?.id;
      ownerType = "expert";
    } else {
      const rp = await prisma.researcherProfile.findUnique({ where: { userId: session.sub } });
      ownerProfileId = rp?.id;
      ownerType = "researcher";
    }

    if (!ownerProfileId) {
      return apiError("NOT_FOUND", "Profile not found for your account", 404, ctx.requestId);
    }

    const body = await request.json();
    const parsed = CreateProjectSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid project data", 400, ctx.requestId, parsed.error.flatten());
    }

    const created = await prisma.project.create({
      data: { ...parsed.data, ownerProfileId, ownerType },
    });
    return apiSuccess(created, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
