import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  try {
    const resp = await callAssistantAi("/admin/teams/fairness");
    if (resp.ok) return apiSuccess(await resp.json(), ctx.requestId);
  } catch {
    // Fallback
  }
  return apiSuccess({ enabled: true, total_proposals: 0, concentration_alerts: [] }, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireRole(ctx.session, ["admin"]);
    const body = await request.json();
    const resp = await callAssistantAi("/admin/teams/kill-switch", {
      method: "POST",
      body: { enabled: Boolean(body.enabled) },
    });
    return apiSuccess(await resp.json(), ctx.requestId);
  },
  { requireCsrf: true }
);
