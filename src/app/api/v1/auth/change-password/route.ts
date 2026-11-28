import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { verifyPassword, hashPassword, validatePasswordPolicy } from "@/lib/auth/password";
import { ChangePasswordSchema } from "@/lib/validations/auth";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = ChangePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid request data", 400, ctx.requestId, parsed.error.flatten());
    }

    const { currentPassword, newPassword } = parsed.data;
    const policy = validatePasswordPolicy(newPassword);
    if (!policy.valid) {
      return apiError("VALIDATION_ERROR", "Password does not meet security policy", 400, ctx.requestId, {
        password: policy.errors,
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.sub },
      select: { id: true, passwordHash: true },
    });

    if (!user || !user.passwordHash) {
      return apiError("INVALID_CREDENTIALS", "Current password is incorrect", 400, ctx.requestId);
    }

    const valid = await verifyPassword(currentPassword, user.passwordHash);
    if (!valid) {
      return apiError("INVALID_CREDENTIALS", "Current password is incorrect", 400, ctx.requestId);
    }

    const passwordHash = await hashPassword(newPassword);
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
      prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      prisma.auditLog.create({
        data: {
          actorId: user.id,
          action: "auth.password_change",
          entityType: "User",
          entityId: user.id,
          ip: ctx.ip,
          userAgent: ctx.userAgent,
        },
      }),
    ]);

    return apiSuccess({ message: "Password updated. Other sessions have been signed out." }, ctx.requestId);
  },
  { requireCsrf: true }
);
