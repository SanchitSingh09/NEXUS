import { NextRequest } from "next/server";
import { z } from "zod";
import { withApiHandler, apiError, requireRole } from "@/lib/api/handler";
import { proxyToAiService } from "@/lib/ai/proxy";

export const runtime = "nodejs";

const Schema = z
  .object({
    text: z.string().min(1).max(10000),
    structure: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireRole(ctx.session, ["citizen", "admin"]);
    const body = await request.json();
    const parsed = Schema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid breakdown request", 400, ctx.requestId, parsed.error.flatten());
    }

    return proxyToAiService(request, ctx, "/ai/v1/problems/breakdown", parsed.data, {
      modelLabel: "llm:breakdown_v1",
    });
  },
  { requireCsrf: true }
);
