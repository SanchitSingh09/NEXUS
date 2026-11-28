import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { InstitutionType } from "@prisma/client";
import { withApiHandler, apiSuccess } from "@/lib/api/handler";

export const runtime = "nodejs";

const ALLOWED_TYPES = new Set(["university", "research_institute", "company", "ngo", "government"]);

export const GET = withApiHandler(async (request: NextRequest, ctx) => {
  const { searchParams } = new URL(request.url);
  const typeParam = searchParams.get("type");
  const type = typeParam && ALLOWED_TYPES.has(typeParam) ? (typeParam as InstitutionType) : undefined;
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "50"), 100);
  const cursor = searchParams.get("cursor") ?? undefined;

  const items = await prisma.institution.findMany({
    where: type ? { type } : undefined,
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: {
      _count: { select: { researcherProfiles: true, expertProfiles: true } },
    },
  });

  const hasMore = items.length > limit;
  const data = hasMore ? items.slice(0, -1) : items;
  const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : undefined;

  return apiSuccess(data, ctx.requestId, 200, { limit, nextCursor, hasMore });
});
