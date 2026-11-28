import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { id } = await routeParams!.params;
  try {
    const resp = await callAssistantAi(`/agent/sessions/${id}?user_id=${encodeURIComponent(session.sub)}`);
    if (!resp.ok) return apiError("NOT_FOUND", "Session not found", resp.status, ctx.requestId);
    return apiSuccess(await resp.json(), ctx.requestId);
  } catch {
    return apiError("AI_UNAVAILABLE", "Assistant unavailable", 503, ctx.requestId);
  }
});

export const DELETE = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { id } = await routeParams!.params;
    try {
      const resp = await callAssistantAi(`/agent/sessions/${id}?user_id=${encodeURIComponent(session.sub)}`, {
        method: "DELETE",
      });
      if (!resp.ok) return apiError("NOT_FOUND", "Session not found", resp.status, ctx.requestId);
      return apiSuccess(await resp.json(), ctx.requestId);
    } catch {
      return apiError("AI_UNAVAILABLE", "Assistant unavailable", 503, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
