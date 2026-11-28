import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const DELETE = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { id } = await routeParams!.params;
    try {
      const resp = await callAssistantAi(`/agent/memory/${id}?user_id=${encodeURIComponent(session.sub)}`, {
        method: "DELETE",
      });
      if (resp.ok) return apiSuccess(await resp.json(), ctx.requestId);
    } catch {
      // Fallback DB delete
    }
    const deleted = await prisma.agentMemory.deleteMany({ where: { id, userId: session.sub } });
    if (deleted.count === 0) return apiError("NOT_FOUND", "Memory not found", 404, ctx.requestId);
    return apiSuccess({ deleted: true }, ctx.requestId);
  },
  { requireCsrf: true }
);
