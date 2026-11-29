import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

const CreateSubmissionSchema = z
  .object({
    inputMethod: z.enum(["text", "image", "document", "voice"]).default("text"),
    title: z.string().min(1).max(200).trim().optional(),
    description: z.string().max(10000).trim().optional(),
    originalText: z.string().max(10000).optional(),
    originalLanguage: z.string().max(16).optional(),
    outputLanguage: z.string().max(16).optional(),
    visibility: z.enum(["public", "private"]).default("private"),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const session = requireVerified(ctx.session);
  const items = await prisma.problem.findMany({
    where: { submitterId: session.sub },
    orderBy: { updatedAt: "desc" },
    take: 25,
    select: {
      id: true,
      title: true,
      status: true,
      inputMethod: true,
      processingStatus: true,
      originalLanguage: true,
      outputLanguage: true,
      visibility: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { submissionAssets: true } },
    },
  });
  return apiSuccess(items, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireVerified(ctx.session);
    const body = await request.json().catch(() => ({}));
    const parsed = CreateSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid submission payload", 400, ctx.requestId, parsed.error.flatten());
    }

    const d = parsed.data;
    const draftTitle = d.title || "Untitled Challenge Draft";
    const draftDesc = d.description || d.originalText || "Draft societal challenge submission.";

    const created = await prisma.problem.create({
      data: {
        submitterId: session.sub,
        title: draftTitle,
        description: draftDesc,
        inputMethod: d.inputMethod,
        originalText: d.originalText ?? (d.description || null),
        originalLanguage: d.originalLanguage ?? null,
        outputLanguage: d.outputLanguage ?? null,
        visibility: d.visibility,
        status: "draft",
        processingStatus: "draft",
      },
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
        createdAt: true,
        updatedAt: true,
      },
    });

    return apiSuccess(created, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
