import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const FeedbackSchema = z
  .object({
    runId: z.string().uuid(),
    rating: z.enum(["up", "down"]),
    reason: z.string().max(200).optional(),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = FeedbackSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid feedback", 400, ctx.requestId, parsed.error.flatten());
    }
    const created = await prisma.agentFeedback.create({
      data: {
        runId: parsed.data.runId,
        userId: session.sub,
        rating: parsed.data.rating,
        reason: parsed.data.reason,
      },
    });
    return apiSuccess(created, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
