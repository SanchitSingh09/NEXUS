import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const UpdateMatchSchema = z
  .object({
    status: z.enum(["suggested", "accepted", "rejected", "expired"]),
    reason: z.string().max(120).optional(),
  })
  .strict();

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { id } = await routeParams!.params;

    const match = await prisma.match.findUnique({
      where: { id },
      include: { problem: { select: { submitterId: true } } },
    });
    if (!match) return apiError("NOT_FOUND", "Match not found", 404, ctx.requestId);

    const isOwner = match.problem.submitterId === session.sub;
    let isMatchedProfile = false;
    if (session.role === "researcher") {
      const rp = await prisma.researcherProfile.findUnique({ where: { userId: session.sub } });
      isMatchedProfile = rp?.id === match.profileId;
    } else if (session.role === "expert") {
      const ep = await prisma.expertProfile.findUnique({ where: { userId: session.sub } });
      isMatchedProfile = ep?.id === match.profileId;
    }

    if (session.role !== "admin" && !isOwner && !isMatchedProfile) {
      return apiError("FORBIDDEN", "You cannot update this match", 403, ctx.requestId);
    }

    const body = await request.json();
    const parsed = UpdateMatchSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid status", 400, ctx.requestId, parsed.error.flatten());
    }

    const updated = await prisma.$transaction(async (tx) => {
      const m = await tx.match.update({
        where: { id },
        data: { status: parsed.data.status },
      });
      await tx.feedbackEvent.create({
        data: {
          matchId: id,
          userId: session.sub,
          eventType: `match_${parsed.data.status}`,
          reason: parsed.data.reason,
          rankingPosition: match.rankAtCreation,
          scoreSnapshot: match.scoreBreakdown ?? undefined,
        },
      });
      return m;
    });

    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);
