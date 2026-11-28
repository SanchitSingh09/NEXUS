import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const googleConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
  return apiSuccess({ google: googleConfigured }, ctx.requestId);
});
