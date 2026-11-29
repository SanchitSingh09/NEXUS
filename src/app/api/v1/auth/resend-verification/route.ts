import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { generateOpaqueToken } from "@/lib/auth/tokens";
import { sanitizeRelativeRedirect, sendVerificationEmail } from "@/lib/auth/email";

export const runtime = "nodejs";

const RESEND_COOLDOWN_MS = 60_000;

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);

    let nextPath: string | null = null;
    try {
      const body = await request.json();
      if (body && typeof body.next === "string") {
        nextPath = sanitizeRelativeRedirect(body.next);
      }
    } catch {
      // Optional JSON body
    }

    const user = await prisma.user.findUnique({
      where: { id: session.sub, deletedAt: null },
      select: { id: true, email: true, fullName: true, emailVerifiedAt: true },
    });

    if (!user) {
      return apiError("UNAUTHORIZED", "Authentication required", 401, ctx.requestId);
    }

    if (user.emailVerifiedAt) {
      return apiSuccess(
        {
          alreadyVerified: true,
          message: "Your email address is already verified.",
        },
        ctx.requestId
      );
    }

    const latestToken = await prisma.emailVerificationToken.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });

    if (latestToken) {
      const elapsed = Date.now() - latestToken.createdAt.getTime();
      if (elapsed < RESEND_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
        return apiError(
          "RATE_LIMITED",
          `Please wait ${retryAfterSeconds} seconds before requesting another verification email.`,
          429,
          ctx.requestId
        );
      }
    }

    const { raw, hash } = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      prisma.emailVerificationToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      prisma.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: hash,
          expiresAt,
        },
      }),
      prisma.auditLog.create({
        data: {
          actorId: user.id,
          action: "user.resend_verification",
          entityType: "User",
          entityId: user.id,
          ip: request.headers.get("x-forwarded-for") ?? undefined,
          userAgent: request.headers.get("user-agent") ?? undefined,
        },
      }),
    ]);

    try {
      await sendVerificationEmail(user.email, user.fullName, raw, nextPath);
    } catch (mailErr) {
      console.error("[ResendVerification] Failed to send email:", mailErr);
      return apiError(
        "EMAIL_DELIVERY_FAILED",
        "Unable to send the verification email right now. Please try again.",
        503,
        ctx.requestId
      );
    }

    return apiSuccess(
      {
        alreadyVerified: false,
        cooldownSeconds: 60,
        message: "Verification email sent. Please check your inbox and follow the verification link.",
      },
      ctx.requestId
    );
  },
  { requireCsrf: true }
);
