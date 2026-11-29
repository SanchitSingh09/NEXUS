import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { evaluateProblemAccess } from "@/lib/privacy/policy";
import { recordAuditEvent } from "@/lib/privacy/audit";

export const runtime = "nodejs";

const InviteSchema = z
  .object({
    email: z.string().email().max(180).transform((s) => s.trim().toLowerCase()),
    permissionLevel: z.enum(["view", "comment", "edit"]).default("view"),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireVerified(ctx.session);
  const { id } = await routeParams!.params;

  const prob = await prisma.problem.findUnique({
    where: { id },
    select: { id: true, submitterId: true, visibility: true, status: true, organisationId: true, deletedAt: true },
  });
  if (!prob) return apiError("NOT_FOUND", "Challenge not found", 404, ctx.requestId);

  const decision = evaluateProblemAccess({ id: session.sub, role: session.role }, prob, null, "share");
  if (!decision.allowed) return apiError("FORBIDDEN", decision.reason, 403, ctx.requestId);

  const collabs = await prisma.challengeCollaborator.findMany({
    where: { problemId: id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      problemId: true,
      userId: true,
      invitedEmail: true,
      permissionLevel: true,
      status: true,
      expiresAt: true,
      acceptedAt: true,
      revokedAt: true,
      createdAt: true,
    },
  });
  return apiSuccess(collabs, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    const prob = await prisma.problem.findUnique({
      where: { id },
      select: { id: true, submitterId: true, visibility: true, status: true, organisationId: true, deletedAt: true },
    });
    if (!prob) return apiError("NOT_FOUND", "Challenge not found", 404, ctx.requestId);

    const decision = evaluateProblemAccess({ id: session.sub, role: session.role }, prob, null, "invite");
    if (!decision.allowed) return apiError("FORBIDDEN", decision.reason, 403, ctx.requestId);

    const body = await request.json().catch(() => ({}));
    const parsed = InviteSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid collaborator invitation", 400, ctx.requestId, parsed.error.flatten());
    }

    const invitedUser = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { id: true },
    });

    const rawToken = crypto.randomBytes(24).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const collab = await prisma.challengeCollaborator.upsert({
      where: { problemId_invitedEmail: { problemId: id, invitedEmail: parsed.data.email } },
      update: {
        userId: invitedUser?.id ?? null,
        permissionLevel: parsed.data.permissionLevel,
        inviteTokenHash: tokenHash,
        status: invitedUser ? "accepted" : "pending",
        acceptedAt: invitedUser ? new Date() : null,
        revokedAt: null,
        expiresAt,
      },
      create: {
        problemId: id,
        userId: invitedUser?.id ?? null,
        invitedEmail: parsed.data.email,
        permissionLevel: parsed.data.permissionLevel,
        inviteTokenHash: tokenHash,
        status: invitedUser ? "accepted" : "pending",
        invitedById: session.sub,
        acceptedAt: invitedUser ? new Date() : null,
        expiresAt,
      },
      select: {
        id: true,
        problemId: true,
        userId: true,
        invitedEmail: true,
        permissionLevel: true,
        status: true,
        expiresAt: true,
        acceptedAt: true,
      },
    });

    await recordAuditEvent({
      actorId: session.sub,
      action: "collaborator_invited",
      entityType: "problem",
      entityId: id,
      meta: { permissionLevel: parsed.data.permissionLevel, status: collab.status },
    });

    return apiSuccess(collab, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
