import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { addEvaluationNote, assertProblemShortlistAccess } from "@/lib/research/shortlist-service";

export const runtime = "nodejs";

const AddNoteSchema = z
  .object({
    content: z.string().min(1).max(5000).trim(),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { id } = await routeParams!.params;

  const item = await prisma.shortlistItem.findUnique({
    where: { id },
    include: { shortlist: true },
  });
  if (!item) {
    return apiError("NOT_FOUND", "Shortlist item not found", 404, ctx.requestId);
  }

  try {
    await assertProblemShortlistAccess(item.shortlist.problemId, session.sub, session.role, "view");

    const notes = await prisma.evaluationNote.findMany({
      where: { shortlistItemId: id },
      include: {
        author: { select: { id: true, fullName: true, role: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return apiSuccess(
      notes.map((n) => ({
        id: n.id,
        content: n.content,
        authorId: n.authorId,
        authorName: n.author.fullName || "Evaluator",
        authorRole: n.author.role,
        isOwnNote: n.authorId === session.sub,
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString(),
      })),
      ctx.requestId
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error fetching notes";
    if (msg.includes("ACCESS_DENIED")) {
      return apiError("FORBIDDEN", msg, 403, ctx.requestId);
    }
    return apiError("INTERNAL_ERROR", msg, 500, ctx.requestId);
  }
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { id } = await routeParams!.params;
    const body = await request.json();
    const parsed = AddNoteSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Note content is required", 400, ctx.requestId, parsed.error.flatten());
    }

    try {
      const note = await addEvaluationNote(id, session.sub, session.role, parsed.data.content);
      return apiSuccess(note, ctx.requestId, 201);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error adding evaluation note";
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
