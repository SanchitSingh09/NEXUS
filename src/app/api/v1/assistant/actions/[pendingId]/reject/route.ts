import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const POST = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { pendingId } = await routeParams!.params;
    try {
      const resp = await callAssistantAi(`/agent/actions/${pendingId}/reject`, {
        method: "POST",
        body: { user_id: session.sub },
      });
      if (!resp.ok) return apiError("ACTION_FAILED", "Rejection failed", resp.status, ctx.requestId);
      return apiSuccess(await resp.json(), ctx.requestId);
    } catch {
      return apiError("AI_UNAVAILABLE", "Assistant unavailable", 503, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
