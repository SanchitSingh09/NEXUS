import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import {
  signAccessToken,
  generateRefreshToken,
  generateOpaqueToken,
} from "@/lib/auth/tokens";
import { setAuthCookies } from "@/lib/auth/session";
import { checkLoginRateLimit } from "@/lib/auth/rate-limiter";
import { successResponse, Errors } from "@/lib/api/response";
import { LoginSchema } from "@/lib/validations/auth";
import { v4 as uuidv4 } from "uuid";

export const runtime = "nodejs";

const LOCKOUT_THRESHOLD = 10;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = LoginSchema.safeParse(body);

    if (!parsed.success) {
      return Errors.VALIDATION(parsed.error.flatten());
    }

    const { email, password, rememberMe } = parsed.data;
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const userAgent = request.headers.get("user-agent") ?? "unknown";

    // Rate limit by IP and email
    const ipLimit = checkLoginRateLimit(`ip:${ip}`);
    const emailLimit = checkLoginRateLimit(`email:${email}`);

    if (!ipLimit.allowed || !emailLimit.allowed) {
      const retryAfterMs = Math.max(
        ipLimit.retryAfterMs,
        emailLimit.retryAfterMs
      );
      return Errors.RATE_LIMITED(retryAfterMs);
    }

    // Find user - use generic error to prevent account enumeration
    const user = await prisma.user.findUnique({
      where: { email, deletedAt: null },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        passwordHash: true,
        failedLoginCount: true,
        lockedUntil: true,
        emailVerifiedAt: true,
      },
    });

    const genericError = () =>
      NextResponse.json(
        {
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Invalid email or password",
            requestId: uuidv4(),
          },
        },
        { status: 401 }
      );

    if (!user || !user.passwordHash) {
      return genericError();
    }

    // Check account lock
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const retryAfterMs = user.lockedUntil.getTime() - Date.now();
      return Errors.RATE_LIMITED(retryAfterMs);
    }

    if (user.status === "suspended") {
      return NextResponse.json(
        {
          error: {
            code: "ACCOUNT_SUSPENDED",
            message: "Your account has been suspended. Please contact support.",
            requestId: uuidv4(),
          },
        },
        { status: 403 }
      );
    }

    const passwordValid = await verifyPassword(password, user.passwordHash);

    if (!passwordValid) {
      const newFailCount = user.failedLoginCount + 1;
      const shouldLock = newFailCount >= LOCKOUT_THRESHOLD;

      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: newFailCount,
          lockedUntil: shouldLock
            ? new Date(Date.now() + LOCKOUT_DURATION_MS)
            : undefined,
        },
      });

      await prisma.auditLog.create({
        data: {
          actorId: user.id,
          action: "auth.login.failed",
          entityType: "User",
          entityId: user.id,
          meta: { failCount: newFailCount, locked: shouldLock },
          ip,
          userAgent,
        },
      });

      return genericError();
    }

    // Reset failed login count on success
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    // Generate tokens
    const accessToken = await signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
    });

    const { raw: refreshRaw, hash: refreshHash, family } = generateRefreshToken();
    const { raw: csrfRaw } = generateOpaqueToken(16);

    const refreshExpiresAt = new Date(
      Date.now() + (rememberMe ? 30 : 7) * 24 * 60 * 60 * 1000
    );

    await prisma.$transaction([
      prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: refreshHash,
          expiresAt: refreshExpiresAt,
          userAgent,
          ip,
          family,
        },
      }),
      prisma.auditLog.create({
        data: {
          actorId: user.id,
          action: "auth.login.success",
          entityType: "User",
          entityId: user.id,
          ip,
          userAgent,
        },
      }),
    ]);

    const response = successResponse({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        status: user.status,
        emailVerified: !!user.emailVerifiedAt,
      },
    });

    setAuthCookies(response as NextResponse, accessToken, refreshRaw, csrfRaw, rememberMe);
    return response;
  } catch (error) {
    return Errors.INTERNAL(error);
  }
}
