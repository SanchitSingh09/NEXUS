import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return apiSuccess({ status: "ready", database: "connected" }, ctx.requestId);
  } catch (error) {
    return apiError("SERVICE_UNAVAILABLE", "Database is not ready", 503, ctx.requestId, error);
  }
});
