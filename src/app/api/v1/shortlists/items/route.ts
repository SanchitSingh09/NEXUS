import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiError, apiSuccess, requireRole } from "@/lib/api/handler";
import { addCandidateToShortlist, removeCandidateFromShortlist } from "@/lib/research/shortlist-service";
import { CandidateEvalStatus } from "@prisma/client";

export const runtime = "nodejs";

const AddShortlistItemSchema = z
  .object({
    problemId: z.string().uuid(),
    profileId: z.string().uuid(),
    profileType: z.enum(["researcher", "expert"]),
    initialStatus: z
      .enum(["saved", "under_review", "strong_candidate", "selected", "not_selected"])
      .optional(),
    note: z.string().max(2000).optional(),
  })
  .strict();

const RemoveShortlistItemSchema = z
  .object({
    shortlistItemId: z.string().uuid().optional(),
    problemId: z.string().uuid().optional(),
    profileId: z.string().uuid().optional(),
    profileType: z.enum(["researcher", "expert"]).optional(),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = AddShortlistItemSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid shortlist item data", 400, ctx.requestId, parsed.error.flatten());
    }

    try {
      const result = await addCandidateToShortlist({
        problemId: parsed.data.problemId,
        profileId: parsed.data.profileId,
        profileType: parsed.data.profileType,
        userId: session.sub,
        userRole: session.role,
        initialStatus: parsed.data.initialStatus as CandidateEvalStatus | undefined,
        note: parsed.data.note,
      });

      return apiSuccess(
        {
          item: result.item,
          alreadyShortlisted: result.alreadyShortlisted,
          message: result.alreadyShortlisted
            ? "Candidate is already on the shortlist"
            : "Candidate added to shortlist successfully",
        },
        ctx.requestId,
        result.alreadyShortlisted ? 200 : 201
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error adding candidate to shortlist";
      if (msg.includes("PROBLEM_NOT_FOUND")) {
        return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
      }
      if (msg.includes("ACCESS_DENIED")) {
        return apiError("FORBIDDEN", msg, 403, ctx.requestId);
      }
      return apiError("INTERNAL_ERROR", msg, 500, ctx.requestId);
    }
  },
  { requireCsrf: true }
);

export const DELETE = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json().catch(() => ({}));
    const parsed = RemoveShortlistItemSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid remove request", 400, ctx.requestId, parsed.error.flatten());
    }

    let targetItemId = parsed.data.shortlistItemId;

    if (!targetItemId && parsed.data.problemId && parsed.data.profileId && parsed.data.profileType) {
      const item = await prisma.shortlistItem.findFirst({
        where: {
          profileId: parsed.data.profileId,
          profileType: parsed.data.profileType,
          shortlist: { problemId: parsed.data.problemId },
        },
      });
      if (item) {
        targetItemId = item.id;
      }
    }

    if (!targetItemId) {
      return apiError("NOT_FOUND", "Shortlist item not found for candidate", 404, ctx.requestId);
    }

    try {
      const result = await removeCandidateFromShortlist(targetItemId, session.sub, session.role);
      return apiSuccess(result, ctx.requestId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error removing candidate from shortlist";
      if (msg.includes("SHORTLIST_ITEM_NOT_FOUND")) {
        return apiError("NOT_FOUND", "Shortlist item not found", 404, ctx.requestId);
      }
      if (msg.includes("ACCESS_DENIED")) {
        return apiError("FORBIDDEN", msg, 403, ctx.requestId);
      }
      return apiError("INTERNAL_ERROR", msg, 500, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
