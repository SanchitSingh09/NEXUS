import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";
import { getFeatureFlags, updateFeatureFlags } from "@/lib/ops/flags";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  let aiOps: Record<string, unknown> = { unavailable: true };
  let jobs: unknown[] = [];
  try {
    const [statusResp, jobsResp] = await Promise.all([
      callAssistantAi("/ops/status"),
      callAssistantAi("/ops/jobs"),
    ]);
    if (statusResp.ok) aiOps = (await statusResp.json()) as Record<string, unknown>;
    if (jobsResp.ok) {
      const j = (await jobsResp.json()) as { jobs?: unknown[] };
      jobs = j.jobs ?? [];
    }
  } catch {
    // Fallback when AI service is offline
  }

  const [dbPing, recentEval] = await Promise.all([
    prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
    prisma.evalRun.findFirst({ orderBy: { startedAt: "desc" } }).catch(() => null),
  ]);

  return apiSuccess(
    {
      dbConnected: dbPing,
      flags: getFeatureFlags(),
      aiOps,
      jobs,
      lastEvalRun: recentEval,
    },
    ctx.requestId
  );
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireRole(ctx.session, ["admin"]);
    const body = await request.json();
    const action = String(body.action || "");

    if (action === "update_flags") {
      const updated = updateFeatureFlags({
        assistantEnabled: body.assistantEnabled,
        multiAgentTeamsEnabled: body.multiAgentTeamsEnabled,
        learnedRankerEnabled: body.learnedRankerEnabled,
        maintenanceMode: body.maintenanceMode,
        maintenanceBanner: body.maintenanceBanner,
      });
      return apiSuccess({ flags: updated }, ctx.requestId);
    }

    if (action === "set_degradation") {
      const resp = await callAssistantAi("/ops/degradation", {
        method: "POST",
        body: { level: body.level ?? null, reason: body.reason ?? null },
      });
      return apiSuccess(await resp.json(), ctx.requestId);
    }

    if (action === "reconcile") {
      const resp = await callAssistantAi("/ops/reconcile", { method: "POST" });
      return apiSuccess(await resp.json(), ctx.requestId);
    }

    return apiError("VALIDATION_ERROR", "Unsupported ops action", 400, ctx.requestId);
  },
  { requireCsrf: true }
);
