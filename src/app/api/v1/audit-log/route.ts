import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  const { searchParams } = new URL(request.url);
  const action = searchParams.get("action") ?? undefined;
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "30"), 100);
  const cursor = searchParams.get("cursor") ?? undefined;

  const items = await prisma.auditLog.findMany({
    where: action ? { action } : undefined,
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });

  const hasMore = items.length > limit;
  const data = hasMore ? items.slice(0, -1) : items;
  const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : undefined;

  return apiSuccess(data, ctx.requestId, 200, { limit, nextCursor, hasMore });
});
