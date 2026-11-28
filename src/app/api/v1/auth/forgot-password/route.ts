import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { generateOpaqueToken } from "@/lib/auth/tokens";
import { sendPasswordResetEmail } from "@/lib/auth/email";
import { checkPasswordResetRateLimit } from "@/lib/auth/rate-limiter";
import { successResponse, Errors } from "@/lib/api/response";
import { ForgotPasswordSchema } from "@/lib/validations/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = ForgotPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return Errors.VALIDATION(parsed.error.flatten());
    }

    const { email } = parsed.data;

    // Rate limit by email
    const limit = checkPasswordResetRateLimit(email);
    if (!limit.allowed) {
      return Errors.RATE_LIMITED(limit.retryAfterMs);
    }

    // Always return success to prevent account enumeration
    const user = await prisma.user.findUnique({
      where: { email, deletedAt: null },
      select: { id: true, fullName: true, email: true },
    });

    if (user) {
      // Invalidate existing reset tokens
      await prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() }, // mark as used to invalidate
      });

      const { raw, hash } = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hash,
          expiresAt,
        },
      });

      sendPasswordResetEmail(user.email, user.fullName, raw).catch((err) => {
        console.error("[ForgotPassword] Failed to send reset email:", err);
      });
    }

    return successResponse({
      message: "If an account exists with that email, a password reset link has been sent.",
    });
  } catch (error) {
    return Errors.INTERNAL(error);
  }
}
