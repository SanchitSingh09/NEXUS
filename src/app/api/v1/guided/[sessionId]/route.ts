import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { sessionId } = await routeParams!.params;

    const existing = await prisma.guidedSession.findUnique({ where: { id: sessionId } });
    if (!existing) return apiError("NOT_FOUND", "Guided session not found", 404, ctx.requestId);
    if (session.role !== "admin" && existing.userId !== session.sub) {
      return apiError("FORBIDDEN", "You do not own this guided session", 403, ctx.requestId);
    }

    const body = (await request.json().catch(() => ({}))) as {
      answers?: Record<string, string>;
      skippedQuestionIds?: string[];
      userEditedDescription?: string | null;
      confirmationStatus?: "pending" | "accepted_improved" | "kept_original" | "edited";
      status?: "active" | "completed" | "abandoned";
    };

    const updated = await prisma.guidedSession.update({
      where: { id: sessionId },
      data: {
        ...(body.answers !== undefined ? { answers: body.answers } : {}),
        ...(body.skippedQuestionIds !== undefined ? { skippedQuestionIds: body.skippedQuestionIds } : {}),
        ...(body.userEditedDescription !== undefined ? { userEditedDescription: body.userEditedDescription } : {}),
        ...(body.confirmationStatus !== undefined ? { confirmationStatus: body.confirmationStatus } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
      },
    });

    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);
