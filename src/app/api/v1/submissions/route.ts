import crypto from "node:crypto";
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
    workflowStage: z.string().max(40).optional(),
    draftState: z.record(z.string(), z.unknown()).optional(),
    visibility: z.enum(["public", "private"]).default("private"),
  })
  .strict();

export const GET = withApiHandler(async (request: NextRequest, ctx) => {
  const session = requireVerified(ctx.session);
  const url = new URL(request.url);
  const statusFilter = url.searchParams.get("status");
  const filterMode = url.searchParams.get("filter") || "all";
  const q = (url.searchParams.get("q") || "").trim();
  const sort = url.searchParams.get("sort") || "updated";

  const where: Record<string, unknown> = {
    submitterId: session.sub,
    deletedAt: null,
  };
  if (statusFilter === "draft") {
    where.status = "draft";
  }
  if (q) {
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
    ];
  }
  if (filterMode === "needs_review") {
    where.processingStatus = "awaiting_user_review";
  } else if (filterMode === "interrupted") {
    where.processingStatus = { in: ["failed", "processing"] };
  } else if (filterMode === "ready") {
    where.processingStatus = { in: ["ready_for_analysis", "completed"] };
  } else if (filterMode === "recent") {
    where.updatedAt = { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) };
  }

  const orderBy =
    sort === "created"
      ? ({ createdAt: "desc" } as const)
      : sort === "title"
        ? ({ title: "asc" } as const)
        : ({ updatedAt: "desc" } as const);

  const items = await prisma.problem.findMany({
    where,
    orderBy,
    take: 50,
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      inputMethod: true,
      processingStatus: true,
      draftVersion: true,
      workflowStage: true,
      originalLanguage: true,
      outputLanguage: true,
      visibility: true,
      retentionExpiresAt: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { submissionAssets: true, draftRevisions: true } },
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
    const retentionExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

    const created = await prisma.problem.create({
      data: {
        submitterId: session.sub,
        title: draftTitle,
        description: draftDesc,
        inputMethod: d.inputMethod,
        originalText: d.originalText ?? (d.description || null),
        originalLanguage: d.originalLanguage ?? null,
        outputLanguage: d.outputLanguage ?? null,
        workflowStage: d.workflowStage || "input",
        draftState: (d.draftState as object) ?? undefined,
        visibility: d.visibility,
        status: "draft",
        processingStatus: "draft",
        draftVersion: 1,
        retentionExpiresAt,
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
        createdAt: true,
        updatedAt: true,
      },
    });

    const fp = crypto.createHash("sha256").update(`${draftTitle}\n${draftDesc}`).digest("hex");
    await prisma.draftRevision.create({
      data: {
        problemId: created.id,
        userId: session.sub,
        versionNumber: 1,
        contentFingerprint: fp,
        actorType: "user",
        operationType: "autosave",
        title: draftTitle,
        description: draftDesc,
        draftState: (d.draftState as object) ?? undefined,
      },
    });

    return apiSuccess(created, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
