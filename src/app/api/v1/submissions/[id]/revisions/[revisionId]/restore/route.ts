import crypto from "node:crypto";
import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

export const POST = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id, revisionId } = await routeParams!.params;

    const submission = await prisma.problem.findUnique({
      where: { id },
      select: {
        id: true,
        submitterId: true,
        title: true,
        description: true,
        draftState: true,
        draftVersion: true,
        deletedAt: true,
      },
    });
    if (!submission || submission.deletedAt) return apiError("NOT_FOUND", "Draft not found", 404, ctx.requestId);
    if (session.role !== "admin" && submission.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not own this draft", 403, ctx.requestId);
    }

    const rev = await prisma.draftRevision.findFirst({
      where: { id: revisionId, problemId: id },
    });
    if (!rev) return apiError("NOT_FOUND", "Revision not found", 404, ctx.requestId);

    // Non-destructive: preserve current state first if not already snapshotted at current version
    const currentFp = crypto
      .createHash("sha256")
      .update(`${submission.title}\n${submission.description}`)
      .digest("hex");
    await prisma.draftRevision.create({
      data: {
        problemId: id,
        userId: session.sub,
        versionNumber: submission.draftVersion,
        contentFingerprint: currentFp,
        actorType: "user",
        operationType: "pre_restore_snapshot",
        title: submission.title,
        description: submission.description,
        draftState: (submission.draftState as object) ?? undefined,
      },
    });

    const nextVersion = submission.draftVersion + 1;
    const updated = await prisma.problem.update({
      where: { id },
      data: {
        title: rev.title,
        description: rev.description,
        draftState: (rev.draftState as object) ?? undefined,
        draftVersion: nextVersion,
      },
      select: {
        id: true,
        title: true,
        description: true,
        draftState: true,
        draftVersion: true,
        updatedAt: true,
      },
    });

    const restoredFp = crypto.createHash("sha256").update(`${rev.title}\n${rev.description}`).digest("hex");
    await prisma.draftRevision.create({
      data: {
        problemId: id,
        userId: session.sub,
        versionNumber: nextVersion,
        contentFingerprint: restoredFp,
        actorType: "user",
        operationType: "restore",
        title: rev.title,
        description: rev.description,
        draftState: (rev.draftState as object) ?? undefined,
      },
    });

    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);
