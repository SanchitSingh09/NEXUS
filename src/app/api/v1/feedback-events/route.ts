import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const CreateFeedbackSchema = z
  .object({
    matchId: z.string().uuid(),
    eventType: z.string().min(2).max(60),
    rating: z.number().int().min(1).max(5).optional(),
    reason: z.string().max(120).optional(),
    comment: z.string().max(1000).optional(),
    rankingPosition: z.number().int().min(1).optional(),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = CreateFeedbackSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid feedback event", 400, ctx.requestId, parsed.error.flatten());
    }

    const match = await prisma.match.findUnique({ where: { id: parsed.data.matchId } });
    if (!match) return apiError("NOT_FOUND", "Match not found", 404, ctx.requestId);

    const created = await prisma.feedbackEvent.create({
      data: {
        ...parsed.data,
        userId: session.sub,
        scoreSnapshot: match.scoreBreakdown ?? undefined,
      },
    });
    return apiSuccess(created, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
