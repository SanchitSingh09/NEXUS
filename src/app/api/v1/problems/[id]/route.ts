import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/db";
import { problemsRepository } from "@/lib/repositories/problems.repository";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { evaluateProblemAccess, sanitizeProblemForViewer } from "@/lib/privacy/policy";
import { recordAuditEvent } from "@/lib/privacy/audit";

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
    visibility: z.enum(["public", "private", "organisation_only", "restricted_collaboration"]).optional(),
    status: z.enum(["draft", "submitted", "under_review", "matched", "in_progress", "resolved", "closed"]).optional(),
    sdgNumbers: z.array(z.number().int().min(1).max(17)).max(17).optional(),
    structured: z.record(z.string(), z.unknown()).optional(),
    userConfirmedText: z.string().max(10000).optional(),
  })
  .strict();

async function loadActorAndGrant(userId: string | undefined, role: string | undefined, problemId: string) {
  if (!userId || !role) return { actor: null, grant: null };
  const [u, grant] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, organisationId: true } }),
    prisma.challengeCollaborator.findFirst({
      where: { problemId, userId },
      select: { status: true, permissionLevel: true },
    }),
  ]);
  return {
    actor: u ? { id: u.id, role: u.role, organisationId: u.organisationId } : { id: userId, role },
    grant,
  };
}

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const { id } = await routeParams!.params;
  const problem = await problemsRepository.findById(id);
  if (!problem) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);

  const { actor, grant } = await loadActorAndGrant(ctx.session?.sub, ctx.session?.role, id);
  const decision = evaluateProblemAccess(
    actor,
    {
      id: problem.id,
      submitterId: problem.submitterId,
      visibility: problem.visibility,
      status: problem.status,
      organisationId: (problem as { organisationId?: string | null }).organisationId ?? null,
      deletedAt: (problem as { deletedAt?: Date | null }).deletedAt ?? null,
    },
    grant,
    "view"
  );

  if (!decision.allowed) {
    return apiError("FORBIDDEN", decision.reason, 403, ctx.requestId);
  }

  return apiSuccess(sanitizeProblemForViewer(problem as Record<string, unknown>, decision), ctx.requestId);
});

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;
    const existing = await prisma.problem.findUnique({ where: { id } });
    if (!existing) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);

    const { actor, grant } = await loadActorAndGrant(session.sub, session.role, id);
    const body = await request.json();
    const parsed = UpdateProblemSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid problem update", 400, ctx.requestId, parsed.error.flatten());
    }

    const op = parsed.data.visibility !== undefined ? "manage_visibility" : "edit";
    const decision = evaluateProblemAccess(actor, existing, grant, op);
    if (!decision.allowed) {
      return apiError("FORBIDDEN", decision.reason, 403, ctx.requestId);
    }

    if (
      parsed.data.status &&
      ["under_review", "matched", "closed"].includes(parsed.data.status) &&
      session.role !== "admin"
    ) {
      return apiError("FORBIDDEN", "Only administrators can set moderation status", 403, ctx.requestId);
    }

    const updated = await problemsRepository.update(id, {
      ...parsed.data,
      structured: parsed.data.structured as Prisma.InputJsonValue | undefined,
    });

    if (parsed.data.visibility && parsed.data.visibility !== existing.visibility) {
      const action =
        parsed.data.visibility === "public"
          ? "challenge_published"
          : existing.visibility === "public"
            ? "challenge_unpublished"
            : "visibility_changed";
      await recordAuditEvent({
        actorId: session.sub,
        action,
        entityType: "problem",
        entityId: id,
        meta: { fromVisibility: existing.visibility, toVisibility: parsed.data.visibility },
      });
    } else {
      await recordAuditEvent({
        actorId: session.sub,
        action: "challenge_edited",
        entityType: "problem",
        entityId: id,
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
    const existing = await prisma.problem.findUnique({ where: { id } });
    if (!existing) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);

    const { actor, grant } = await loadActorAndGrant(session.sub, session.role, id);
    const decision = evaluateProblemAccess(actor, existing, grant, "delete");
    if (!decision.allowed) {
      return apiError("FORBIDDEN", decision.reason, 403, ctx.requestId);
    }

    await problemsRepository.delete(id);
    await recordAuditEvent({
      actorId: session.sub,
      action: "challenge_deleted",
      entityType: "problem",
      entityId: id,
    });
    return apiSuccess({ deleted: true }, ctx.requestId);
  },
  { requireCsrf: true }
);
