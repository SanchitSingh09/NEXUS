import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { recordAuditEvent } from "@/lib/privacy/audit";

export const runtime = "nodejs";

const RequestCollaborationSchema = z
  .object({
    message: z.string().max(1000).optional(),
    roleSuggestion: z.string().max(100).optional(),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { id } = await routeParams!.params;

  const collab = await prisma.challengeCollaborator.findFirst({
    where: {
      problemId: id,
      OR: [{ userId: session.sub }, { invitedEmail: session.email }],
    },
    select: {
      id: true,
      status: true,
      permissionLevel: true,
      createdAt: true,
      acceptedAt: true,
    },
  });

  return apiSuccess(
    {
      hasAccess: collab?.status === "accepted",
      status: collab ? collab.status : "none",
      permissionLevel: collab?.permissionLevel ?? null,
      collabId: collab?.id ?? null,
    },
    ctx.requestId
  );
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { id } = await routeParams!.params;

    const prob = await prisma.problem.findUnique({
      where: { id },
      select: { id: true, title: true, submitterId: true, visibility: true, status: true },
    });
    if (!prob) return apiError("NOT_FOUND", "Challenge not found", 404, ctx.requestId);

    if (prob.submitterId === session.sub) {
      return apiError("BAD_REQUEST", "You cannot request collaboration on your own challenge", 400, ctx.requestId);
    }

    const body = await request.json().catch(() => ({}));
    const parsed = RequestCollaborationSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid collaboration request", 400, ctx.requestId, parsed.error.flatten());
    }

    // Check existing collaborator record
    const existing = await prisma.challengeCollaborator.findFirst({
      where: {
        problemId: id,
        OR: [{ userId: session.sub }, { invitedEmail: session.email }],
      },
    });

    if (existing && existing.status === "accepted") {
      return apiSuccess({ success: true, status: "accepted", message: "You are already an active collaborator." }, ctx.requestId);
    }
    if (existing && existing.status === "pending") {
      return apiSuccess({ success: true, status: "pending", message: "Collaboration request is already pending." }, ctx.requestId);
    }

    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const collab = await prisma.challengeCollaborator.upsert({
      where: { problemId_invitedEmail: { problemId: id, invitedEmail: session.email } },
      update: {
        userId: session.sub,
        permissionLevel: "view",
        status: "pending",
        invitedById: session.sub,
        revokedAt: null,
        expiresAt,
      },
      create: {
        problemId: id,
        userId: session.sub,
        invitedEmail: session.email,
        permissionLevel: "view",
        status: "pending",
        invitedById: session.sub,
        expiresAt,
      },
    });

    // Notify submitter of incoming collaboration interest
    await prisma.notification.create({
      data: {
        userId: prob.submitterId,
        type: "collaboration_request",
        payload: {
          problemId: id,
          problemTitle: prob.title,
          requesterId: session.sub,
          requesterEmail: session.email,
          roleSuggestion: parsed.data.roleSuggestion,
          message: parsed.data.message,
          collabId: collab.id,
        },
      },
    }).catch(() => {});

    await recordAuditEvent({
      actorId: session.sub,
      action: "collaboration_interest_expressed",
      entityType: "problem",
      entityId: id,
      meta: { message: parsed.data.message ? "provided" : "none" },
    });

    return apiSuccess(
      {
        success: true,
        status: "pending",
        collabId: collab.id,
        message: "Your collaboration request has been submitted to the challenge lead.",
      },
      ctx.requestId,
      201
    );
  },
  { requireCsrf: true }
);
