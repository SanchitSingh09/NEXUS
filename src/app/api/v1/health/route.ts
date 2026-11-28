import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  return apiSuccess(
    {
      status: "ok",
      service: "nexus-match",
      uptimeSeconds: Math.floor(process.uptime()),
    },
    ctx.requestId
  );
});
