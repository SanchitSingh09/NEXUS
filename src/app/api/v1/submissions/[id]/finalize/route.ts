import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

const FinalizeSchema = z
  .object({
    idempotencyKey: z.string().min(8).max(128).optional(),
    title: z.string().min(5).max(200).trim(),
    description: z.string().min(20).max(20000).trim(),
    domainId: z.string().uuid().nullable().optional(),
    subdomain: z.string().max(120).nullable().optional(),
    geography: z.string().max(200).nullable().optional(),
    urgency: z.enum(["low", "medium", "high", "critical"]).default("medium"),
    stakeholders: z.array(z.string().max(120)).max(25).default([]),
    sdgTags: z.array(z.number().int().min(1).max(17)).max(17).default([]),
    visibility: z.enum(["public", "private", "organisation_only", "restricted_collaboration"]).default("private"),
    structured: z.record(z.string(), z.unknown()).nullable().optional(),
    userConfirmedText: z.string().max(20000).nullable().optional(),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    const body = await request.json().catch(() => ({}));
    const parsed = FinalizeSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid challenge submission fields", 400, ctx.requestId, parsed.error.flatten());
    }

    const d = parsed.data;
    const idempKey = request.headers.get("x-idempotency-key") || d.idempotencyKey || `${id}:finalize`;

    // Idempotent replay check: if already finalized with this key, return existing challenge without duplicating
    const existingByKey = await prisma.problem.findUnique({
      where: { submissionIdempotencyKey: idempKey },
      select: { id: true, submitterId: true, title: true, status: true, submittedAt: true },
    });
    if (existingByKey) {
      if (session.role !== "admin" && existingByKey.submitterId !== session.sub) {
        return apiError("FORBIDDEN", "Access denied", 403, ctx.requestId);
      }
      return apiSuccess({ ...existingByKey, idempotentReplay: true }, ctx.requestId);
    }

    const existing = await prisma.problem.findUnique({
      where: { id },
      select: { id: true, submitterId: true, status: true, deletedAt: true },
    });
    if (!existing || existing.deletedAt) return apiError("NOT_FOUND", "Draft not found", 404, ctx.requestId);
    if (session.role !== "admin" && existing.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not own this draft", 403, ctx.requestId);
    }
    if (existing.status !== "draft") {
      return apiSuccess({ id: existing.id, status: existing.status, idempotentReplay: true }, ctx.requestId);
    }

    const updated = await prisma.problem.update({
      where: { id },
      data: {
        title: d.title,
        description: d.description,
        domainId: d.domainId ?? null,
        subdomain: d.subdomain ?? null,
        geography: d.geography ?? null,
        urgency: d.urgency,
        stakeholders: d.stakeholders,
        visibility: d.visibility,
        structured: (d.structured as object) ?? undefined,
        userConfirmedText: d.userConfirmedText ?? d.description,
        status: "submitted",
        processingStatus: "completed",
        workflowStage: "submitted",
        submittedAt: new Date(),
        submissionIdempotencyKey: idempKey,
      },
      select: {
        id: true,
        title: true,
        status: true,
        processingStatus: true,
        workflowStage: true,
        visibility: true,
        submittedAt: true,
      },
    });

    if (d.sdgTags.length > 0) {
      await prisma.problemSdg.deleteMany({ where: { problemId: id } });
      await prisma.problemSdg.createMany({
        data: d.sdgTags.map((sdgNumber) => ({ problemId: id, sdgNumber })),
        skipDuplicates: true,
      });
    }

    return apiSuccess({ ...updated, idempotentReplay: false }, ctx.requestId);
  },
  { requireCsrf: true }
);
