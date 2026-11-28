import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);

  const [guardrailCounts, recentGuardrails, evalRuns, baselines, policies, openModeration, openContests] =
    await Promise.all([
      prisma.guardrailEvent.groupBy({
        by: ["action", "checkName"],
        _count: { _all: true },
      }),
      prisma.guardrailEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          endpoint: true,
          layer: true,
          checkName: true,
          action: true,
          severity: true,
          reasonCode: true,
          createdAt: true,
        },
      }),
      prisma.evalRun.findMany({ orderBy: { startedAt: "desc" }, take: 20 }),
      prisma.evalBaseline.findMany({ orderBy: [{ suite: "asc" }, { metric: "asc" }] }),
      prisma.policyVersion.findMany({ orderBy: { effectiveFrom: "desc" }, take: 20 }),
      prisma.moderationItem.count({ where: { status: "open" } }),
      prisma.matchContest.count({ where: { status: "open" } }),
    ]);

  let aiQuality: Record<string, unknown> = {};
  try {
    const resp = await callAssistantAi("/admin/quality");
    if (resp.ok) {
      aiQuality = (await resp.json()) as Record<string, unknown>;
    }
  } catch {
    aiQuality = { unavailable: true };
  }

  return apiSuccess(
    {
      guardrailCounts,
      recentGuardrails,
      evalRuns,
      baselines,
      policies,
      openModeration,
      openContests,
      aiQuality,
    },
    ctx.requestId
  );
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireRole(ctx.session, ["admin"]);
    const body = await request.json();

    if (body.action === "safe_mode") {
      try {
        const resp = await callAssistantAi("/admin/safe-mode", {
          method: "POST",
          body: { enabled: Boolean(body.enabled), reason: body.reason ?? null },
        });
        if (resp.ok) {
          return apiSuccess(await resp.json(), ctx.requestId);
        }
      } catch {
        return apiError("AI_UNAVAILABLE", "AI service unavailable to toggle safe mode", 503, ctx.requestId);
      }
    }

    return apiError("VALIDATION_ERROR", "Unsupported safety action", 400, ctx.requestId);
  },
  { requireCsrf: true }
);
