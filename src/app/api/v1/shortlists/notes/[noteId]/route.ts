import { NextRequest } from "next/server";
import { z } from "zod";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { updateEvaluationNote, deleteEvaluationNote } from "@/lib/research/shortlist-service";

export const runtime = "nodejs";

const EditNoteSchema = z
  .object({
    content: z.string().min(1).max(5000).trim(),
  })
  .strict();

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { noteId } = await routeParams!.params;
    const body = await request.json();
    const parsed = EditNoteSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Note content is required", 400, ctx.requestId, parsed.error.flatten());
    }

    try {
      const updated = await updateEvaluationNote(noteId, session.sub, session.role, parsed.data.content);
      return apiSuccess(updated, ctx.requestId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error editing note";
      if (msg.includes("NOTE_NOT_FOUND")) {
        return apiError("NOT_FOUND", "Evaluation note not found", 404, ctx.requestId);
      }
      if (msg.includes("FORBIDDEN")) {
        return apiError("FORBIDDEN", "You can only edit notes you created", 403, ctx.requestId);
      }
      return apiError("INTERNAL_ERROR", msg, 500, ctx.requestId);
    }
  },
  { requireCsrf: true }
);

export const DELETE = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { noteId } = await routeParams!.params;

    try {
      const res = await deleteEvaluationNote(noteId, session.sub, session.role);
      return apiSuccess(res, ctx.requestId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error deleting note";
      if (msg.includes("NOTE_NOT_FOUND")) {
        return apiError("NOT_FOUND", "Evaluation note not found", 404, ctx.requestId);
      }
      if (msg.includes("FORBIDDEN")) {
        return apiError("FORBIDDEN", "You can only delete notes you created", 403, ctx.requestId);
      }
      return apiError("INTERNAL_ERROR", msg, 500, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
