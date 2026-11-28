import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const memories = await prisma.agentMemory.findMany({
    where: { userId: session.sub },
    orderBy: { updatedAt: "desc" },
  });
  return apiSuccess({ memories }, ctx.requestId);
});

export const DELETE = withApiHandler(
  async (_request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    try {
      const resp = await callAssistantAi(`/agent/memory?user_id=${encodeURIComponent(session.sub)}`, {
        method: "DELETE",
      });
      if (resp.ok) return apiSuccess(await resp.json(), ctx.requestId);
    } catch {
      // Fallback DB delete if AI service down
    }
    const res = await prisma.agentMemory.deleteMany({ where: { userId: session.sub } });
    return apiSuccess({ deleted: res.count }, ctx.requestId);
  },
  { requireCsrf: true }
);
