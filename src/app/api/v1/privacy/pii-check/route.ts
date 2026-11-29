import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { detectPotentialPii } from "@/lib/privacy/pii";

export const runtime = "nodejs";

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireVerified(ctx.session);
    const body = (await request.json().catch(() => null)) as { text?: string } | null;
    if (!body?.text) {
      return apiError("VALIDATION_ERROR", "Text is required.", 400, ctx.requestId);
    }
    const findings = detectPotentialPii(body.text);
    return apiSuccess({ findings, hasPotentialPii: findings.length > 0 }, ctx.requestId);
  },
  { requireCsrf: true }
);
