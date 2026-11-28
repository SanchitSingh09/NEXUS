import { NextRequest } from "next/server";
import { z } from "zod";
import { withApiHandler, apiError } from "@/lib/api/handler";
import { proxyToAiService } from "@/lib/ai/proxy";

export const runtime = "nodejs";

const Schema = z
  .object({
    text: z.string().min(1).max(10000),
    tokenizers: z.array(z.string()).optional(),
    include_ids: z.boolean().optional(),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const body = await request.json();
    const parsed = Schema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid token analysis request", 400, ctx.requestId, parsed.error.flatten());
    }

    return proxyToAiService(request, ctx, "/ai/v1/analyze/tokens", parsed.data, {
      modelLabel: "tokenizers:wp+bpe+sp",
      extractTokensIn: (data) => {
        const results = data?.results as Record<string, { token_count?: number }> | undefined;
        return results?.wordpiece?.token_count ?? null;
      },
    });
  },
  { requireCsrf: true }
);
