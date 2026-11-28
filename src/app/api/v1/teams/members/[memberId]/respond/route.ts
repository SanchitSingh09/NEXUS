import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["researcher", "expert", "admin"]);
    const { memberId } = await routeParams!.params;

    const tm = await prisma.teamMember.findUnique({ where: { id: memberId } });
    if (!tm) return apiError("NOT_FOUND", "Invitation not found", 404, ctx.requestId);

    // Check ownership of the profile
    if (session.role !== "admin") {
      const rp = tm.profileType === "researcher" ? await prisma.researcherProfile.findUnique({ where: { userId: session.sub } }) : null;
      const ep = tm.profileType === "expert" ? await prisma.expertProfile.findUnique({ where: { userId: session.sub } }) : null;
      if ((rp?.id ?? ep?.id) !== tm.profileId) {
        return apiError("FORBIDDEN", "You can only respond to your own invitation", 403, ctx.requestId);
      }
    }

    const body = await request.json().catch(() => ({}));
    const resp = await callAssistantAi(`/teams/members/${memberId}/respond`, {
      method: "POST",
      body: { user_id: session.sub, action: body.action === "decline" ? "decline" : "accept", reason: body.reason ?? "" },
    });
    if (!resp.ok) return apiError("FAILED", "Could not record response", resp.status, ctx.requestId);
    return apiSuccess(await resp.json(), ctx.requestId);
  },
  { requireCsrf: true }
);
