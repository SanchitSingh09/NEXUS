import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { evaluateProblemAccess } from "@/lib/privacy/policy";
import { recordAuditEvent } from "@/lib/privacy/audit";

export const runtime = "nodejs";

const RespondSchema = z
  .object({
    action: z.enum(["accept", "reject"]),
  })
  .strict();

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id, collabId } = await routeParams!.params;

    const collab = await prisma.challengeCollaborator.findFirst({
      where: { id: collabId, problemId: id },
    });
    if (!collab) return apiError("NOT_FOUND", "Collaboration grant not found", 404, ctx.requestId);

    const isRecipient = collab.userId === session.sub || collab.invitedEmail === session.email;
    if (!isRecipient) return apiError("FORBIDDEN", "Only the invited collaborator can respond.", 403, ctx.requestId);

    const body = await request.json().catch(() => ({}));
    const parsed = RespondSchema.safeParse(body);
    if (!parsed.success) return apiError("VALIDATION_ERROR", "Invalid action", 400, ctx.requestId);

    const nextStatus = parsed.data.action === "accept" ? "accepted" : "rejected";
    const updated = await prisma.challengeCollaborator.update({
      where: { id: collabId },
      data: {
        userId: session.sub,
        status: nextStatus,
        acceptedAt: nextStatus === "accepted" ? new Date() : null,
      },
      select: { id: true, status: true, permissionLevel: true, acceptedAt: true },
    });

    await recordAuditEvent({
      actorId: session.sub,
      action: `collaborator_${nextStatus}`,
      entityType: "problem",
      entityId: id,
    });

    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);

export const DELETE = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id, collabId } = await routeParams!.params;

    const prob = await prisma.problem.findUnique({
      where: { id },
      select: { id: true, submitterId: true, visibility: true, status: true, organisationId: true, deletedAt: true },
    });
    if (!prob) return apiError("NOT_FOUND", "Challenge not found", 404, ctx.requestId);

    const decision = evaluateProblemAccess({ id: session.sub, role: session.role }, prob, null, "revoke");
    if (!decision.allowed) return apiError("FORBIDDEN", decision.reason, 403, ctx.requestId);

    const updated = await prisma.challengeCollaborator.update({
      where: { id: collabId },
      data: { status: "revoked", revokedAt: new Date() },
      select: { id: true, status: true, revokedAt: true },
    });

    await recordAuditEvent({
      actorId: session.sub,
      action: "collaborator_revoked",
      entityType: "problem",
      entityId: id,
      meta: { collabId },
    });

    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);
