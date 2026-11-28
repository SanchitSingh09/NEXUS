import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { hashPassword, validatePasswordPolicy } from "@/lib/auth/password";
import { generateOpaqueToken } from "@/lib/auth/tokens";
import { sendVerificationEmail } from "@/lib/auth/email";
import { successResponse, Errors } from "@/lib/api/response";
import { SignUpSchema } from "@/lib/validations/auth";
import { COMMON_PASSWORDS } from "@/lib/auth/common-passwords";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = SignUpSchema.safeParse(body);

    if (!parsed.success) {
      return Errors.VALIDATION(parsed.error.flatten());
    }

    const { email, password, fullName, role } = parsed.data;

    // Check password policy
    const { valid, errors } = validatePasswordPolicy(password);
    if (!valid) {
      return Errors.VALIDATION({ password: errors });
    }

    // Check common passwords
    if (COMMON_PASSWORDS.has(password.toLowerCase())) {
      return Errors.VALIDATION({
        password: ["This password is too common. Please choose a stronger one."],
      });
    }

    // Check if email already exists
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return Errors.CONFLICT(
        "An account with this email already exists"
      );
    }

    const passwordHash = await hashPassword(password);

    // Create user and verification token in a transaction
    const { user, verificationToken } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName,
          role: role as "citizen" | "researcher" | "expert",
          status: "pending_verification",
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          status: true,
          createdAt: true,
        },
      });

      const { raw, hash } = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

      await tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: hash,
          expiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "user.signup",
          entityType: "User",
          entityId: user.id,
          ip: request.headers.get("x-forwarded-for") ?? undefined,
          userAgent: request.headers.get("user-agent") ?? undefined,
        },
      });

      return { user, verificationToken: raw };
    });

    // Send verification email (non-blocking, log error but don't fail)
    sendVerificationEmail(email, fullName, verificationToken).catch((err) => {
      console.error("[Signup] Failed to send verification email:", err);
    });

    return successResponse(
      {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          status: user.status,
        },
        message: "Account created. Please check your email to verify your account.",
      },
      201
    );
  } catch (error) {
    return Errors.INTERNAL(error);
  }
}
