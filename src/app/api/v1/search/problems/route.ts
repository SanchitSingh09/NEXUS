import { NextRequest } from "next/server";
import { z } from "zod";
import { withApiHandler, apiError, apiSuccess, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const Schema = z
  .object({
    query: z.string().min(3).max(2000),
    k: z.number().int().min(1).max(30).optional().default(10),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireRole(ctx.session, ["researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = Schema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid problem search request", 400, ctx.requestId, parsed.error.flatten());
    }

    const baseUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
    const secret = process.env.AI_SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

    try {
      const res = await fetch(`${baseUrl}/ai/v1/search/problems`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": secret,
          "X-Request-ID": ctx.requestId,
        },
        body: JSON.stringify(parsed.data),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        return apiError("AI_UNAVAILABLE", "Problem similarity search unavailable", 503, ctx.requestId);
      }
      return apiSuccess(await res.json(), ctx.requestId);
    } catch {
      return apiError("AI_UNAVAILABLE", "AI service is unavailable", 503, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
