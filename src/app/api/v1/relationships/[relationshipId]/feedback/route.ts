import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

const FeedbackSchema = z
  .object({
    feedbackType: z.enum([
      "relevant",
      "not_relevant",
      "incorrect_duplicate",
      "related_not_duplicate",
      "useful_collaboration",
    ]),
    reviewStatus: z.enum(["active", "saved", "dismissed", "collaboration_requested"]).optional(),
    note: z.string().max(500).optional(),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { relationshipId } = await routeParams!.params;

    const rel = await prisma.challengeRelationship.findUnique({
      where: { id: relationshipId },
      include: {
        sourceProblem: { select: { submitterId: true } },
        targetProblem: { select: { visibility: true, submitterId: true } },
      },
    });
    if (!rel) return apiError("NOT_FOUND", "Relationship not found", 404, ctx.requestId);

    const canAccessTarget =
      rel.targetProblem.visibility === "public" ||
      rel.targetProblem.submitterId === session.sub ||
      session.role === "admin";
    const canAccessSource = rel.sourceProblem.submitterId === session.sub || session.role === "admin";
    if (!canAccessSource && !canAccessTarget) {
      return apiError("FORBIDDEN", "Access denied", 403, ctx.requestId);
    }

    const body = await request.json().catch(() => ({}));
    const parsed = FeedbackSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid relationship feedback", 400, ctx.requestId, parsed.error.flatten());
    }

    const fb = await prisma.challengeRelationshipFeedback.upsert({
      where: { relationshipId_userId: { relationshipId, userId: session.sub } },
      update: {
        feedbackType: parsed.data.feedbackType,
        note: parsed.data.note ?? null,
      },
      create: {
        relationshipId,
        userId: session.sub,
        feedbackType: parsed.data.feedbackType,
        note: parsed.data.note ?? null,
      },
    });

    if (parsed.data.reviewStatus && canAccessSource) {
      await prisma.challengeRelationship.update({
        where: { id: relationshipId },
        data: { reviewStatus: parsed.data.reviewStatus },
      });
    }

    return apiSuccess(fb, ctx.requestId);
  },
  { requireCsrf: true }
);
