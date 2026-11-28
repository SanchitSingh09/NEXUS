import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { successResponse, Errors } from "@/lib/api/response";

export const runtime = "nodejs";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get("limit") ?? `${DEFAULT_LIMIT}`), MAX_LIMIT);
    const cursor = searchParams.get("cursor") ?? undefined;

    const domains = await prisma.domain.findMany({
      take: limit + 1,
      cursor: cursor ? { id: cursor } : undefined,
      orderBy: { name: "asc" },
      include: {
        _count: { select: { problems: true } },
      },
    });

    const hasMore = domains.length > limit;
    const items = hasMore ? domains.slice(0, -1) : domains;
    const nextCursor = hasMore ? items[items.length - 1].id : undefined;

    return successResponse(items, 200, { limit, nextCursor, hasMore });
  } catch (error) {
    return Errors.INTERNAL(error);
  }
}
