import { NextRequest } from "next/server";
import { z } from "zod";
import { withApiHandler, apiError } from "@/lib/api/handler";
import { proxyToAiService } from "@/lib/ai/proxy";

export const runtime = "nodejs";

const Schema = z
  .object({
    text: z.string().min(1).max(10000),
    layer: z.number().int().min(0).max(24).nullable().optional(),
    head: z.union([z.number().int().min(0).max(24), z.literal("mean")]).nullable().optional(),
    max_tokens: z.number().int().min(4).max(128).optional(),
    session_id: z.string().max(64).nullable().optional(),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const body = await request.json();
    const parsed = Schema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid attention request", 400, ctx.requestId, parsed.error.flatten());
    }

    return proxyToAiService(request, ctx, "/ai/v1/analyze/attention", parsed.data, {
      modelLabel: process.env.ATTENTION_MODEL_NAME || "distilbert-base-uncased",
      extractTokensIn: (data) => (Array.isArray(data?.tokens) ? data.tokens.length : null),
    });
  },
  { requireCsrf: true }
);
