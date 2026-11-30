import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { getCandidateDecisionHistory } from "@/lib/research/shortlist-service";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { id } = await routeParams!.params;

  try {
    const history = await getCandidateDecisionHistory(id, session.sub, session.role);
    return apiSuccess(history, ctx.requestId);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error fetching decision history";
    if (msg.includes("SHORTLIST_ITEM_NOT_FOUND")) {
      return apiError("NOT_FOUND", "Shortlist item not found", 404, ctx.requestId);
    }
    if (msg.includes("ACCESS_DENIED")) {
      return apiError("FORBIDDEN", msg, 403, ctx.requestId);
    }
    return apiError("INTERNAL_ERROR", msg, 500, ctx.requestId);
  }
});
