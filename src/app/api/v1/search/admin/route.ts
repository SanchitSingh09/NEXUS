import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiError, apiSuccess, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  const baseUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
  const secret = process.env.AI_SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

  const failedJobs = await prisma.indexJob.findMany({
    where: { status: "failed" },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  try {
    const res = await fetch(`${baseUrl}/ai/v1/search/index-info`, {
      headers: { "X-Service-Token": secret, "X-Request-ID": ctx.requestId },
      signal: AbortSignal.timeout(5000),
    });
    const info = res.ok ? await res.json() : null;
    return apiSuccess({ info, failedJobs }, ctx.requestId);
  } catch {
    return apiSuccess({ info: null, failedJobs }, ctx.requestId);
  }
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireRole(ctx.session, ["admin"]);
    const body = (await request.json().catch(() => ({}))) as { action?: string; retryJobId?: string };

    if (body.retryJobId) {
      await prisma.indexJob.update({
        where: { id: body.retryJobId },
        data: { status: "queued", lastError: null },
      });
      return apiSuccess({ retried: true }, ctx.requestId);
    }

    const baseUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
    const secret = process.env.AI_SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";
    const endpoint =
      body.action === "verify" ? "/ai/v1/search/verify?repair=true" : "/ai/v1/search/rebuild?collection=all";

    try {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method: "POST",
        headers: { "X-Service-Token": secret, "X-Request-ID": ctx.requestId },
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) return apiError("AI_UNAVAILABLE", "Admin index action failed", 503, ctx.requestId);
      return apiSuccess(await res.json(), ctx.requestId);
    } catch {
      return apiError("AI_UNAVAILABLE", "AI service unreachable", 503, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
