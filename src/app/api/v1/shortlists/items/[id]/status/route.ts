import { NextRequest } from "next/server";
import { z } from "zod";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { updateCandidateEvaluationStatus } from "@/lib/research/shortlist-service";
import { CandidateEvalStatus } from "@prisma/client";

export const runtime = "nodejs";

const UpdateStatusSchema = z
  .object({
    status: z.enum(["saved", "under_review", "strong_candidate", "selected", "not_selected"]),
  })
  .strict();

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { id } = await routeParams!.params;
    const body = await request.json();
    const parsed = UpdateStatusSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid evaluation status", 400, ctx.requestId, parsed.error.flatten());
    }

    try {
      const result = await updateCandidateEvaluationStatus(
        id,
        session.sub,
        session.role,
        parsed.data.status as CandidateEvalStatus
      );
      return apiSuccess(result, ctx.requestId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error updating evaluation status";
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
