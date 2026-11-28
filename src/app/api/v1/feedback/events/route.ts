import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const FeedbackEventSchema = z
  .object({
    impressionId: z.string().uuid(),
    profileId: z.string().min(1),
    eventType: z.enum([
      "impression",
      "expanded_evidence",
      "clicked_profile",
      "shortlisted",
      "accepted",
      "rejected",
      "not_relevant",
      "invited",
      "invitation_accepted",
      "invitation_declined",
      "collaboration_started",
      "outcome_resolved",
      "outcome_abandoned",
      "explanation_rating_up",
      "explanation_rating_down",
    ]),
    reason: z.string().max(120).optional(),
    rating: z.number().int().min(1).max(5).optional(),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = FeedbackEventSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid feedback event", 400, ctx.requestId, parsed.error.flatten());
    }

    const imp = await prisma.rankingImpression.findUnique({ where: { id: parsed.data.impressionId } });
    if (!imp) return apiError("NOT_FOUND", "Impression not found", 404, ctx.requestId);

    const prob = await prisma.problem.findUnique({ where: { id: imp.problemId }, select: { submitterId: true } });
    if (!prob) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
    if (session.role !== "admin" && prob.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "Only the problem owner or admin can record feedback for this impression", 403, ctx.requestId);
    }

    const items = (Array.isArray(imp.items) ? imp.items : []) as Array<{
      profile_id: string;
      profile_type?: "researcher" | "expert";
      position?: number;
      features?: Record<string, unknown>;
    }>;
    const matchedItem = items.find((it) => it.profile_id === parsed.data.profileId);
    if (!matchedItem) {
      return apiError("VALIDATION_ERROR", "Profile was not part of the referenced impression", 400, ctx.requestId);
    }

    // Deduplicate identical event within 10 seconds
    const tenSecAgo = new Date(Date.now() - 10 * 1000);
    const dup = await prisma.feedbackEvent.findFirst({
      where: {
        userId: session.sub,
        problemId: imp.problemId,
        profileId: parsed.data.profileId,
        eventType: parsed.data.eventType,
        createdAt: { gte: tenSecAgo },
      },
    });
    if (dup) {
      return apiSuccess(dup, ctx.requestId, 200);
    }

    const created = await prisma.feedbackEvent.create({
      data: {
        problemId: imp.problemId,
        profileId: parsed.data.profileId,
        profileType: matchedItem.profile_type ?? "researcher",
        userId: session.sub,
        eventType: parsed.data.eventType,
        reason: parsed.data.reason,
        rating: parsed.data.rating,
        rankingPosition: matchedItem.position ?? null,
        scoreSnapshot: (matchedItem.features ?? {}) as object,
        surface: imp.surface,
        rankerVersion: imp.rankerVersion,
        shownInRunId: imp.runId,
        source: "real",
      },
    });

    return apiSuccess(created, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
