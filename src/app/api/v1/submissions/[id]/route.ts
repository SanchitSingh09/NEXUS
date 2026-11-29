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
    description: z.string().max(10000).trim().optional(),
    originalText: z.string().max(10000).nullable().optional(),
    normalizedText: z.string().max(10000).nullable().optional(),
    extractedText: z.string().max(20000).nullable().optional(),
    userConfirmedText: z.string().max(10000).nullable().optional(),
    originalLanguage: z.string().max(16).nullable().optional(),
    outputLanguage: z.string().max(16).nullable().optional(),
    visibility: z.enum(["public", "private"]).optional(),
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
      originalLanguage: true,
      outputLanguage: true,
      originalText: true,
      normalizedText: true,
      extractedText: true,
      userConfirmedText: true,
      visibility: true,
      status: true,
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
    },
  });

  if (!submission) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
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
      select: { id: true, submitterId: true, processingStatus: true },
    });
    if (!existing) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
    if (session.role !== "admin" && existing.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not have permission to update this submission", 403, ctx.requestId);
    }

    const body = await request.json().catch(() => ({}));
    const parsed = UpdateSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid submission update", 400, ctx.requestId, parsed.error.flatten());
    }

    const nextStatus = parsed.data.processingStatus as SubmissionProcessingStatus | undefined;
    if (nextStatus && !isValidSubmissionTransition(existing.processingStatus as SubmissionProcessingStatus, nextStatus)) {
      return apiError(
        "INVALID_STATE_TRANSITION",
        `Cannot transition submission from "${existing.processingStatus}" to "${nextStatus}".`,
        409,
        ctx.requestId
      );
    }

    const updated = await prisma.problem.update({
      where: { id },
      data: parsed.data,
      select: {
        id: true,
        title: true,
        description: true,
        inputMethod: true,
        processingStatus: true,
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

    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);
