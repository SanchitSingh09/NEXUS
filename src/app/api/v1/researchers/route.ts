import { NextRequest } from "next/server";
import { Availability } from "@prisma/client";
import { profilesRepository } from "@/lib/repositories/profiles.repository";
import { withApiHandler, apiSuccess } from "@/lib/api/handler";

export const runtime = "nodejs";

const ALLOWED_AVAILABILITY = new Set(["open", "limited", "closed"]);

export const GET = withApiHandler(async (request: NextRequest, ctx) => {
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") ?? undefined;
  const skill = searchParams.get("skill") ?? undefined;
  const institutionId = searchParams.get("institutionId") ?? undefined;
  const availParam = searchParams.get("availability");
  const availability =
    availParam && ALLOWED_AVAILABILITY.has(availParam)
      ? (availParam as Availability)
      : undefined;
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") ?? "12"), 1), 50);
  const cursor = searchParams.get("cursor") ?? undefined;

  const result = await profilesRepository.listResearchers({
    search,
    skill,
    institutionId,
    availability,
    limit,
    cursor,
  });

  return apiSuccess(result.data, ctx.requestId, 200, {
    limit,
    nextCursor: result.nextCursor,
    hasMore: result.hasMore,
    total: result.total,
  });
});
