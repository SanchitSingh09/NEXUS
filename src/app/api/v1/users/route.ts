import { NextRequest } from "next/server";
import { UserRole, UserStatus } from "@prisma/client";
import { usersRepository } from "@/lib/repositories/users.repository";
import { withApiHandler, apiSuccess, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  const { searchParams } = new URL(request.url);
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "25"), 100);
  const cursor = searchParams.get("cursor") ?? undefined;
  const role = searchParams.get("role") as UserRole | null;
  const status = searchParams.get("status") as UserStatus | null;

  const result = await usersRepository.list(
    limit,
    cursor,
    role ?? undefined,
    status ?? undefined
  );

  return apiSuccess(result.data, ctx.requestId, 200, {
    limit,
    nextCursor: result.nextCursor,
    hasMore: result.hasMore,
    total: result.total,
  });
});
