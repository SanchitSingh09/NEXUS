import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const POST = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { runId } = await routeParams!.params;
    try {
      const resp = await callAssistantAi(`/agent/runs/${runId}/cancel`, { method: "POST" });
      if (!resp.ok) return apiError("AI_UNAVAILABLE", "Cancel failed", resp.status, ctx.requestId);
      return apiSuccess(await resp.json(), ctx.requestId);
    } catch {
      return apiError("AI_UNAVAILABLE", "Assistant unavailable", 503, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
