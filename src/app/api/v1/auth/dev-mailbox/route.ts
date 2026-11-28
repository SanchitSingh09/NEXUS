import { NextRequest } from "next/server";
import { getDevEmails } from "@/lib/auth/dev-mailbox";
import { withApiHandler, apiSuccess, apiError } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  if (process.env.NODE_ENV === "production") {
    return apiError("NOT_FOUND", "Dev mailbox is disabled in production", 404, ctx.requestId);
  }
  return apiSuccess({ messages: getDevEmails() }, ctx.requestId);
});
