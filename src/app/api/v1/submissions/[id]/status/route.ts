import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireVerified(ctx.session);
  const { id } = await routeParams!.params;

  const submission = await prisma.problem.findUnique({
    where: { id },
    select: {
      id: true,
      submitterId: true,
      inputMethod: true,
      processingStatus: true,
      updatedAt: true,
      submissionAssets: {
        orderBy: { uploadedAt: "desc" },
        select: {
          id: true,
          originalFilename: true,
          inputCategory: true,
          uploadStatus: true,
          processingStatus: true,
          processingError: true,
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

  return apiSuccess(
    {
      submissionId: submission.id,
      inputMethod: submission.inputMethod,
      processingStatus: submission.processingStatus,
      updatedAt: submission.updatedAt,
      assets: submission.submissionAssets,
    },
    ctx.requestId
  );
});
