import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  try {
    const resp = await callAssistantAi("/admin/agent/runs");
    if (resp.ok) return apiSuccess(await resp.json(), ctx.requestId);
  } catch {
    // Fallback DB query
  }
  const runs = await prisma.agentRun.findMany({ orderBy: { startedAt: "desc" }, take: 50 });
  return apiSuccess({ enabled: true, runs }, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireRole(ctx.session, ["admin"]);
    const body = await request.json();
    const resp = await callAssistantAi("/admin/agent/kill-switch", {
      method: "POST",
      body: { enabled: Boolean(body.enabled) },
    });
    return apiSuccess(await resp.json(), ctx.requestId);
  },
  { requireCsrf: true }
);
