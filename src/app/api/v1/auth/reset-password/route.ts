import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { hashToken } from "@/lib/auth/tokens";
import { hashPassword, validatePasswordPolicy } from "@/lib/auth/password";
import { successResponse, Errors } from "@/lib/api/response";
import { ResetPasswordSchema } from "@/lib/validations/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = ResetPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return Errors.VALIDATION(parsed.error.flatten());
    }

    const { token, password } = parsed.data;

    // Validate password policy
    const { valid, errors } = validatePasswordPolicy(password);
    if (!valid) {
      return Errors.VALIDATION({ password: errors });
    }

    const tokenHash = hashToken(token);

    const resetToken = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, email: true } } },
    });

    if (!resetToken || resetToken.usedAt || resetToken.expiresAt < new Date()) {
      return Errors.VALIDATION({ token: ["Invalid or expired reset link. Please request a new one."] });
    }

    const passwordHash = await hashPassword(password);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: resetToken.userId },
        data: { passwordHash, failedLoginCount: 0, lockedUntil: null },
      }),
      prisma.passwordResetToken.update({
        where: { id: resetToken.id },
        data: { usedAt: new Date() },
      }),
      // Revoke all refresh tokens (all sessions)
      prisma.refreshToken.updateMany({
        where: { userId: resetToken.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      prisma.auditLog.create({
        data: {
          actorId: resetToken.userId,
          action: "auth.password_reset",
          entityType: "User",
          entityId: resetToken.userId,
          ip: request.headers.get("x-forwarded-for") ?? undefined,
          userAgent: request.headers.get("user-agent") ?? undefined,
        },
      }),
    ]);

    return successResponse({ message: "Password reset successfully. Please log in with your new password." });
  } catch (error) {
    return Errors.INTERNAL(error);
  }
}
