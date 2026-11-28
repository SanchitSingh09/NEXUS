import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { hashToken } from "@/lib/auth/tokens";
import { successResponse, Errors } from "@/lib/api/response";
import { VerifyEmailSchema } from "@/lib/validations/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = VerifyEmailSchema.safeParse(body);

    if (!parsed.success) {
      return Errors.VALIDATION(parsed.error.flatten());
    }

    const { token } = parsed.data;
    const tokenHash = hashToken(token);

    const verificationToken = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, email: true, emailVerifiedAt: true } } },
    });

    if (!verificationToken || verificationToken.usedAt || verificationToken.expiresAt < new Date()) {
      return Errors.VALIDATION({ token: ["Invalid or expired verification link. Please request a new one."] });
    }

    if (verificationToken.user.emailVerifiedAt) {
      return successResponse({ message: "Email already verified. You can log in." });
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: verificationToken.userId },
        data: { emailVerifiedAt: new Date(), status: "active" },
      }),
      prisma.emailVerificationToken.update({
        where: { id: verificationToken.id },
        data: { usedAt: new Date() },
      }),
    ]);

    return successResponse({ message: "Email verified successfully. You can now log in." });
  } catch (error) {
    return Errors.INTERNAL(error);
  }
}

// Also handle GET for email link clicks
export async function GET(request: NextRequest) {
  const token = new URL(request.url).searchParams.get("token");
  if (!token) {
    return Errors.VALIDATION({ token: ["Verification token is required"] });
  }

  const fakeRequest = new Request(request.url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });

  return POST(fakeRequest as NextRequest);
}
