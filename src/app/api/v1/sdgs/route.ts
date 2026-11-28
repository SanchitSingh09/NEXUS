import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const sdgs = await prisma.sdg.findMany({ orderBy: { number: "asc" } });
  return apiSuccess(sdgs, ctx.requestId);
});
