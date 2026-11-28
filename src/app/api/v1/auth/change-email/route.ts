import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { generateOpaqueToken } from "@/lib/auth/tokens";
import { sendVerificationEmail } from "@/lib/auth/email";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const ChangeEmailSchema = z
  .object({
    newEmail: z.string().email().toLowerCase().trim(),
    password: z.string().min(1),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = ChangeEmailSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid request data", 400, ctx.requestId, parsed.error.flatten());
    }

    const { newEmail, password } = parsed.data;
    const user = await prisma.user.findUnique({ where: { id: session.sub } });
    if (!user || !user.passwordHash) {
      return apiError("INVALID_CREDENTIALS", "Password verification failed", 401, ctx.requestId);
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      return apiError("INVALID_CREDENTIALS", "Password is incorrect", 401, ctx.requestId);
    }

    const exists = await prisma.user.findUnique({ where: { email: newEmail } });
    if (exists) {
      return apiError("CONFLICT", "An account with this email already exists", 409, ctx.requestId);
    }

    const { raw, hash } = generateOpaqueToken(32);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { email: newEmail, emailVerifiedAt: null, status: "pending_verification" },
      }),
      prisma.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: hash,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      }),
      prisma.auditLog.create({
        data: {
          actorId: user.id,
          action: "auth.email_change",
          entityType: "User",
          entityId: user.id,
          meta: { newEmail },
          ip: ctx.ip,
          userAgent: ctx.userAgent,
        },
      }),
    ]);

    sendVerificationEmail(newEmail, user.fullName, raw).catch((e) =>
      console.error("[ChangeEmail] Failed to send verification email", e)
    );

    return apiSuccess(
      { message: "Email updated. Please verify your new email address." },
      ctx.requestId
    );
  },
  { requireCsrf: true }
);
