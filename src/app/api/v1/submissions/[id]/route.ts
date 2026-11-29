import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { isValidSubmissionTransition, SubmissionProcessingStatus } from "@/lib/submissions/types";

export const runtime = "nodejs";

const UpdateSubmissionSchema = z
  .object({
    inputMethod: z.enum(["text", "image", "document", "voice"]).optional(),
    title: z.string().min(1).max(200).trim().optional(),
    description: z.string().max(20000).trim().optional(),
    originalText: z.string().max(20000).nullable().optional(),
    normalizedText: z.string().max(20000).nullable().optional(),
    extractedText: z.string().max(20000).nullable().optional(),
    userConfirmedText: z.string().max(20000).nullable().optional(),
    originalLanguage: z.string().max(16).nullable().optional(),
    outputLanguage: z.string().max(16).nullable().optional(),
    visibility: z.enum(["public", "private"]).optional(),
    workflowStage: z.string().max(40).optional(),
    draftState: z.record(z.string(), z.unknown()).nullable().optional(),
    expectedVersion: z.number().int().positive().optional(),
    forceOverwrite: z.boolean().optional(),
    createRevision: z.boolean().optional(),
    operationType: z.string().max(40).optional(),
    actorType: z.enum(["user", "system_ai"]).optional(),
    processingStatus: z
      .enum([
        "draft",
        "uploading",
        "uploaded",
        "queued",
        "processing",
        "awaiting_user_review",
        "ready_for_analysis",
        "completed",
        "failed",
        "cancelled",
      ])
      .optional(),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireVerified(ctx.session);
  const { id } = await routeParams!.params;

  const submission = await prisma.problem.findUnique({
    where: { id },
    select: {
      id: true,
      submitterId: true,
      title: true,
      description: true,
      inputMethod: true,
      processingStatus: true,
      draftVersion: true,
      workflowStage: true,
      draftState: true,
      originalLanguage: true,
      outputLanguage: true,
      originalText: true,
      normalizedText: true,
      extractedText: true,
      userConfirmedText: true,
      visibility: true,
      status: true,
      deletedAt: true,
      submittedAt: true,
      createdAt: true,
      updatedAt: true,
      submissionAssets: {
        orderBy: { uploadedAt: "desc" },
        select: {
          id: true,
          originalFilename: true,
          mimeType: true,
          extension: true,
          sizeBytes: true,
          inputCategory: true,
          uploadStatus: true,
          processingStatus: true,
          processingError: true,
          pageCount: true,
          mediaMetadata: true,
          uploadedAt: true,
          processedAt: true,
        },
      },
      draftRevisions: {
        orderBy: { versionNumber: "desc" },
        take: 15,
        select: {
          id: true,
          versionNumber: true,
          actorType: true,
          operationType: true,
          title: true,
          description: true,
          createdAt: true,
        },
      },
      submissionJobs: {
        orderBy: { startedAt: "desc" },
        take: 10,
      },
    },
  });

  if (!submission || submission.deletedAt) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
  if (session.role !== "admin" && submission.submitterId !== session.sub) {
    return apiError("FORBIDDEN", "You do not have access to this submission", 403, ctx.requestId);
  }

  return apiSuccess(submission, ctx.requestId);
});

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    const existing = await prisma.problem.findUnique({
      where: { id },
      select: {
        id: true,
        submitterId: true,
        processingStatus: true,
        draftVersion: true,
        title: true,
        description: true,
        updatedAt: true,
        deletedAt: true,
      },
    });
    if (!existing || existing.deletedAt) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
    if (session.role !== "admin" && existing.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not have permission to update this submission", 403, ctx.requestId);
    }

    const body = await request.json().catch(() => ({}));
    const parsed = UpdateSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid submission update", 400, ctx.requestId, parsed.error.flatten());
    }

    const {
      expectedVersion,
      forceOverwrite,
      createRevision,
      operationType,
      actorType,
      draftState,
      ...updateFields
    } = parsed.data;

    if (expectedVersion !== undefined && !forceOverwrite && expectedVersion !== existing.draftVersion) {
      return apiError(
        "VERSION_CONFLICT",
        "This draft was modified in another session or tab. Review the latest server version before saving.",
        409,
        ctx.requestId,
        {
          serverVersion: existing.draftVersion,
          serverUpdatedAt: existing.updatedAt,
          serverTitle: existing.title,
          serverDescription: existing.description,
        }
      );
    }

    const nextStatus = updateFields.processingStatus as SubmissionProcessingStatus | undefined;
    if (nextStatus && !isValidSubmissionTransition(existing.processingStatus as SubmissionProcessingStatus, nextStatus)) {
      return apiError(
        "INVALID_STATE_TRANSITION",
        `Cannot transition submission from "${existing.processingStatus}" to "${nextStatus}".`,
        409,
        ctx.requestId
      );
    }

    const nextVersion = existing.draftVersion + 1;
    const updated = await prisma.problem.update({
      where: { id },
      data: {
        ...updateFields,
        ...(draftState !== undefined ? { draftState: draftState === null ? undefined : (draftState as object) } : {}),
        ...(nextStatus ? { processingStatus: nextStatus } : {}),
        draftVersion: nextVersion,
      },
      select: {
        id: true,
        title: true,
        description: true,
        inputMethod: true,
        processingStatus: true,
        draftVersion: true,
        workflowStage: true,
        draftState: true,
        originalLanguage: true,
        outputLanguage: true,
        originalText: true,
        normalizedText: true,
        extractedText: true,
        userConfirmedText: true,
        visibility: true,
        status: true,
        updatedAt: true,
      },
    });

    // Snapshot revision when explicitly requested or when content changed and >= 30s elapsed
    const fp = crypto.createHash("sha256").update(`${updated.title}\n${updated.description}`).digest("hex");
    const lastRev = await prisma.draftRevision.findFirst({
      where: { problemId: id },
      orderBy: { versionNumber: "desc" },
      select: { contentFingerprint: true, createdAt: true },
    });
    const elapsedMs = lastRev ? Date.now() - lastRev.createdAt.getTime() : 999_999;
    const contentChanged = !lastRev || lastRev.contentFingerprint !== fp;

    if (contentChanged && (createRevision || elapsedMs >= 30_000)) {
      await prisma.draftRevision.create({
        data: {
          problemId: id,
          userId: session.sub,
          versionNumber: nextVersion,
          contentFingerprint: fp,
          actorType: actorType || "user",
          operationType: operationType || "autosave",
          title: updated.title,
          description: updated.description,
          draftState: (updated.draftState as object) ?? undefined,
        },
      });
    }

    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);

export const DELETE = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    const existing = await prisma.problem.findUnique({
      where: { id },
      select: { id: true, submitterId: true, status: true },
    });
    if (!existing) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
    if (session.role !== "admin" && existing.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not own this draft", 403, ctx.requestId);
    }
    if (existing.status !== "draft") {
      return apiError("FORBIDDEN", "Submitted challenges cannot be deleted via the draft endpoint.", 409, ctx.requestId);
    }

    await prisma.problem.update({
      where: { id },
      data: { deletedAt: new Date(), processingStatus: "cancelled" },
    });

    return apiSuccess({ id, deleted: true, softDeleted: true }, ctx.requestId);
  },
  { requireCsrf: true }
);
