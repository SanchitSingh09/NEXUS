import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireOwnership } from "@/lib/api/handler";

export const runtime = "nodejs";

export const PATCH = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const { id } = await routeParams!.params;
    const notif = await prisma.notification.findUnique({ where: { id } });
    if (!notif) return apiError("NOT_FOUND", "Notification not found", 404, ctx.requestId);

    requireOwnership(ctx.session, notif.userId);
    const updated = await prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
    });
    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);
