import { NextRequest } from "next/server";
import { z } from "zod";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { getSideBySideComparison } from "@/lib/research/candidate-comparison";

export const runtime = "nodejs";

const ComparisonRequestSchema = z
  .object({
    profileIds: z.array(z.string().uuid()).min(2, "Select at least 2 candidates").max(4, "Maximum 4 candidates allowed"),
  })
  .strict();

export const GET = withApiHandler(async (request: NextRequest, ctx, routeParams) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { id: problemId } = await routeParams!.params;
  const { searchParams } = new URL(request.url);
  const rawIds = searchParams.get("profileIds") || searchParams.get("candidates") || "";
  const profileIds = rawIds.split(",").map((s) => s.trim()).filter(Boolean);

  if (profileIds.length < 2) {
    return apiError("VALIDATION_ERROR", "At least 2 candidate profile IDs are required for comparison", 400, ctx.requestId);
  }
  if (profileIds.length > 4) {
    return apiError("VALIDATION_ERROR", "A maximum of 4 candidate profile IDs can be compared side-by-side", 400, ctx.requestId);
  }

  try {
    const comparison = await getSideBySideComparison(problemId, profileIds, session.sub, session.role);
    return apiSuccess(comparison, ctx.requestId);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error generating candidate comparison";
    if (msg.includes("PROBLEM_NOT_FOUND")) {
      return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
    }
    if (msg.includes("ACCESS_DENIED")) {
      return apiError("FORBIDDEN", msg, 403, ctx.requestId);
    }
    return apiError("INTERNAL_ERROR", msg, 500, ctx.requestId);
  }
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { id: problemId } = await routeParams!.params;
    const body = await request.json();
    const parsed = ComparisonRequestSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid comparison parameters", 400, ctx.requestId, parsed.error.flatten());
    }

    try {
      const comparison = await getSideBySideComparison(problemId, parsed.data.profileIds, session.sub, session.role);
      return apiSuccess(comparison, ctx.requestId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error generating candidate comparison";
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
