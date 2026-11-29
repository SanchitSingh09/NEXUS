import crypto from "node:crypto";
import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

export const POST = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    const src = await prisma.problem.findUnique({
      where: { id },
      select: {
        id: true,
        submitterId: true,
        title: true,
        description: true,
        inputMethod: true,
        originalText: true,
        normalizedText: true,
        originalLanguage: true,
        outputLanguage: true,
        draftState: true,
        workflowStage: true,
        deletedAt: true,
      },
    });
    if (!src || src.deletedAt) return apiError("NOT_FOUND", "Draft not found", 404, ctx.requestId);
    if (session.role !== "admin" && src.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not own this draft", 403, ctx.requestId);
    }

    const copyTitle = `${src.title} (Copy)`.slice(0, 200);
    const created = await prisma.problem.create({
      data: {
        submitterId: session.sub,
        title: copyTitle,
        description: src.description,
        inputMethod: src.inputMethod,
        originalText: src.originalText,
        normalizedText: src.normalizedText,
        originalLanguage: src.originalLanguage,
        outputLanguage: src.outputLanguage,
        draftState: (src.draftState as object) ?? undefined,
        workflowStage: src.workflowStage || "input",
        visibility: "private",
        status: "draft",
        processingStatus: "draft",
        draftVersion: 1,
        retentionExpiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      },
    });

    const fp = crypto.createHash("sha256").update(`${copyTitle}\n${src.description}`).digest("hex");
    await prisma.draftRevision.create({
      data: {
        problemId: created.id,
        userId: session.sub,
        versionNumber: 1,
        contentFingerprint: fp,
        actorType: "user",
        operationType: "duplicate",
        title: copyTitle,
        description: src.description,
        draftState: (src.draftState as object) ?? undefined,
      },
    });

    return apiSuccess(created, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
