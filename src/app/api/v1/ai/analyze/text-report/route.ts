import { NextRequest } from "next/server";
import { z } from "zod";
import { withApiHandler, apiError } from "@/lib/api/handler";
import { proxyToAiService } from "@/lib/ai/proxy";

export const runtime = "nodejs";

const Schema = z
  .object({
    text: z.string().min(1).max(10000),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const body = await request.json();
    const parsed = Schema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid text report request", 400, ctx.requestId, parsed.error.flatten());
    }

    return proxyToAiService(request, ctx, "/ai/v1/analyze/text-report", parsed.data, {
      modelLabel: "text-pipeline",
      extractTokensIn: (data) => {
        const length = data?.length as { tokens?: number } | undefined;
        return length?.tokens ?? null;
      },
    });
  },
  { requireCsrf: true }
);
