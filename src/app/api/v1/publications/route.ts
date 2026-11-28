import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const CreatePublicationSchema = z
  .object({
    title: z.string().min(5).max(300).trim(),
    abstract: z.string().min(20).max(5000).trim(),
    year: z.number().int().min(1950).max(2030),
    venue: z.string().max(200).optional(),
    url: z.string().url().optional(),
    doi: z.string().max(120).optional(),
    keywords: z.array(z.string().max(60)).max(10).default([]),
  })
  .strict();

export const GET = withApiHandler(async (request: NextRequest, ctx) => {
  const { searchParams } = new URL(request.url);
  const researcherProfileId = searchParams.get("researcherProfileId") ?? undefined;
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "20"), 100);
  const cursor = searchParams.get("cursor") ?? undefined;

  const items = await prisma.publication.findMany({
    where: researcherProfileId ? { researcherProfileId } : undefined,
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
    const session = requireRole(ctx.session, ["researcher", "admin"]);
    const profile = await prisma.researcherProfile.findUnique({ where: { userId: session.sub } });
    if (!profile) {
      return apiError("NOT_FOUND", "Researcher profile not found for your account", 404, ctx.requestId);
    }

    const body = await request.json();
    const parsed = CreatePublicationSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid publication data", 400, ctx.requestId, parsed.error.flatten());
    }

    const created = await prisma.publication.create({
      data: { ...parsed.data, researcherProfileId: profile.id },
    });
    return apiSuccess(created, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
