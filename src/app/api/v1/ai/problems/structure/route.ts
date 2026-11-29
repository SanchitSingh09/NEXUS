import { NextRequest } from "next/server";
import { z } from "zod";
import { withApiHandler, apiError, requireRole } from "@/lib/api/handler";
import { proxyToAiService } from "@/lib/ai/proxy";

export const runtime = "nodejs";

const Schema = z
  .object({
    text: z.string().min(1).max(10000),
    variant: z.enum(["auto", "zeroshot", "fewshot", "cot", "cot_twostep", "selfconsistency"]).optional().default("auto"),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = Schema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid structure request", 400, ctx.requestId, parsed.error.flatten());
    }

    return proxyToAiService(request, ctx, "/ai/v1/problems/structure", parsed.data, {
      modelLabel: `llm:${parsed.data.variant}`,
      extractTokensIn: (data) => {
        const meta = data?.meta as { tokens_in?: number } | undefined;
        return meta?.tokens_in ?? null;
      },
    });
  },
  { requireCsrf: true }
);
