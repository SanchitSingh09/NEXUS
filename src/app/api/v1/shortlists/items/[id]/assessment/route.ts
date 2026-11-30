import { NextRequest } from "next/server";
import { z } from "zod";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { saveEvaluatorAssessment } from "@/lib/research/shortlist-service";

export const runtime = "nodejs";

const AssessmentSchema = z
  .object({
    researchRelevance: z.number().int().min(1).max(5).nullable().optional(),
    methodologicalFit: z.number().int().min(1).max(5).nullable().optional(),
    practicalExperience: z.number().int().min(1).max(5).nullable().optional(),
    evidenceStrength: z.number().int().min(1).max(5).nullable().optional(),
    interdisciplinaryValue: z.number().int().min(1).max(5).nullable().optional(),
    overallImpression: z.number().int().min(1).max(5).nullable().optional(),
    qualitativeComment: z.string().max(3000).nullable().optional(),
  })
  .strict();

export const PUT = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { id } = await routeParams!.params;
    const body = await request.json();
    const parsed = AssessmentSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid assessment ratings", 400, ctx.requestId, parsed.error.flatten());
    }

    try {
      const assessment = await saveEvaluatorAssessment(id, session.sub, session.role, parsed.data);
      return apiSuccess(assessment, ctx.requestId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error saving assessment";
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
