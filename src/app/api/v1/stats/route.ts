import { NextRequest } from "next/server";
import { domainsRepository } from "@/lib/repositories/domains.repository";
import { withApiHandler, apiSuccess } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const stats = await domainsRepository.getPlatformStats();
  return apiSuccess(stats, ctx.requestId);
});
