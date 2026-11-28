import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { problemsRepository } from "@/lib/repositories/problems.repository";
import { withApiHandler, apiSuccess, apiError, requireOwnership } from "@/lib/api/handler";

export const runtime = "nodejs";

const UpdateProblemSchema = z
  .object({
    title: z.string().min(5).max(200).trim().optional(),
    description: z.string().min(20).max(10000).trim().optional(),
    domainId: z.string().uuid().nullable().optional(),
    subdomain: z.string().max(120).nullable().optional(),
    geography: z.string().max(120).nullable().optional(),
    urgency: z.enum(["low", "medium", "high", "critical"]).optional(),
    stakeholders: z.array(z.string().max(100)).max(15).optional(),
    visibility: z.enum(["public", "private"]).optional(),
    status: z.enum(["draft", "submitted", "under_review", "matched", "in_progress", "resolved", "closed"]).optional(),
    sdgNumbers: z.array(z.number().int().min(1).max(17)).max(17).optional(),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const { id } = await routeParams!.params;
  const problem = await problemsRepository.findById(id);
  if (!problem) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);

  if (
    problem.visibility === "private" &&
    ctx.session?.role !== "admin" &&
    ctx.session?.sub !== problem.submitterId
  ) {
    return apiError("FORBIDDEN", "This problem is private", 403, ctx.requestId);
  }

  return apiSuccess(problem, ctx.requestId);
});

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const { id } = await routeParams!.params;
    const existing = await prisma.problem.findUnique({ where: { id } });
    if (!existing) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);

    const session = requireOwnership(ctx.session, existing.submitterId);

    const body = await request.json();
    const parsed = UpdateProblemSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid problem update", 400, ctx.requestId, parsed.error.flatten());
    }

    // Non-admin cannot set moderation statuses
    if (
      parsed.data.status &&
      ["under_review", "matched", "closed"].includes(parsed.data.status) &&
      session.role !== "admin"
    ) {
      return apiError("FORBIDDEN", "Only administrators can set moderation status", 403, ctx.requestId);
    }

    const updated = await problemsRepository.update(id, parsed.data);
    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);

export const DELETE = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const { id } = await routeParams!.params;
    const existing = await prisma.problem.findUnique({ where: { id } });
    if (!existing) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);

    requireOwnership(ctx.session, existing.submitterId);
    await problemsRepository.delete(id);
    return apiSuccess({ deleted: true }, ctx.requestId);
  },
  { requireCsrf: true }
);
