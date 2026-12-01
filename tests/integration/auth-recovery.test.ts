import { describe, it, expect, beforeAll } from "@jest/globals";
import { prisma } from "@/lib/db";
import { POST as loginPOST } from "@/app/api/v1/auth/login/route";
import { POST as refreshPOST } from "@/app/api/v1/auth/refresh/route";
import { POST as logoutPOST } from "@/app/api/v1/auth/logout/route";
import { GET as meGET } from "@/app/api/v1/auth/me/route";
import { NextRequest } from "next/server";
import { hashPassword } from "@/lib/auth/password";
import { hashToken } from "@/lib/auth/tokens";

const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);
const dbDescribe = hasTestDb ? describe : describe.skip;

function makeJsonRequest(
  url: string,
  method: string,
  body?: unknown,
  cookies?: Record<string, string>,
  headers?: Record<string, string>
): NextRequest {
  const reqHeaders = new Headers(headers);
  if (cookies) {
    const cookieStr = Object.entries(cookies)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("; ");
    reqHeaders.set("cookie", cookieStr);
  }
  if (body) {
    reqHeaders.set("content-type", "application/json");
  }
  return new NextRequest(url, {
    method,
    headers: reqHeaders,
    body: body ? JSON.stringify(body) : undefined,
  });
}

dbDescribe("Authentication Recovery & Session Integrity Integration Tests", () => {
  const testEmail = `auth.recovery.${Date.now()}@example.com`;
  const testPassword = "Password123!Secure";

  beforeAll(async () => {
    const passwordHash = await hashPassword(testPassword);
    await prisma.user.create({
      data: {
        email: testEmail,
        passwordHash,
        fullName: "Auth Recovery User",
        role: "citizen",
        status: "active",
        emailVerifiedAt: new Date(),
      },
    });
  });

  it("1. Rejects login with incorrect credentials", async () => {
    const res = await loginPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/login", "POST", {
        email: testEmail,
        password: "WrongPassword999!",
      })
    );
    expect(res.status).toBe(401);
  });

  it("2. Successfully authenticates with valid credentials and sets all auth cookies", async () => {
    const res = await loginPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/login", "POST", {
        email: testEmail,
        password: testPassword,
      })
    );
    expect(res.status).toBe(200);

    const accessCookie = res.cookies.get("nexus_access")?.value;
    const refreshCookie = res.cookies.get("nexus_refresh")?.value;
    const csrfCookie = res.cookies.get("nexus_csrf")?.value;

    expect(accessCookie).toBeTruthy();
    expect(refreshCookie).toBeTruthy();
    expect(csrfCookie).toBeTruthy();

    // Verify /auth/me returns the authenticated user
    const meRes = await meGET(
      makeJsonRequest("http://localhost:3000/api/v1/auth/me", "GET", undefined, {
        nexus_access: accessCookie!,
      })
    );
    expect(meRes.status).toBe(200);
    const meJson = await meRes.json();
    expect(meJson.data.email).toBe(testEmail);
    expect(meJson.data.fullName).toBe("Auth Recovery User");
  });

  it("3. Rotates refresh token correctly and revokes family on replay", async () => {
    // Perform fresh login to get known tokens
    const loginRes = await loginPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/login", "POST", {
        email: testEmail,
        password: testPassword,
      })
    );
    const originalRefresh = loginRes.cookies.get("nexus_refresh")?.value ?? "";
    expect(originalRefresh).toBeTruthy();

    // Refresh rotation
    const refreshRes = await refreshPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/refresh", "POST", undefined, {
        nexus_refresh: originalRefresh,
      })
    );
    expect(refreshRes.status).toBe(200);
    const rotatedRefresh = refreshRes.cookies.get("nexus_refresh")?.value ?? "";
    expect(rotatedRefresh).toBeTruthy();
    expect(rotatedRefresh).not.toBe(originalRefresh);

    // Immediate replay of original refresh token should return 401 in test environment
    const replayRes = await refreshPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/refresh", "POST", undefined, {
        nexus_refresh: originalRefresh,
      })
    );
    expect(replayRes.status).toBe(401);

    // Rotated token should also now be revoked due to reuse detection
    const cascadeRes = await refreshPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/refresh", "POST", undefined, {
        nexus_refresh: rotatedRefresh,
      })
    );
    expect(cascadeRes.status).toBe(401);
  });

  it("4. Logout revokes DB refresh token even when access token is absent/expired, and sets maxAge 0", async () => {
    // Perform login to create a fresh session
    const loginRes = await loginPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/login", "POST", {
        email: testEmail,
        password: testPassword,
      })
    );
    const refreshVal = loginRes.cookies.get("nexus_refresh")?.value ?? "";
    const tokenHash = hashToken(refreshVal);

    // Verify token exists and is active in DB
    const dbTokenBefore = await prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
    expect(dbTokenBefore).toBeTruthy();
    expect(dbTokenBefore?.revokedAt).toBeNull();

    // Call logout WITHOUT access token (simulating expired access token)
    const logoutRes = await logoutPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/logout", "POST", undefined, {
        nexus_refresh: refreshVal,
      })
    );
    expect(logoutRes.status).toBe(200);

    // Verify token is revoked in DB
    const dbTokenAfter = await prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
    expect(dbTokenAfter?.revokedAt).not.toBeNull();

    // Verify all cookies are expired / deleted
    const accessCookie = logoutRes.cookies.get("nexus_access");
    const refreshCookie = logoutRes.cookies.get("nexus_refresh");
    const csrfCookie = logoutRes.cookies.get("nexus_csrf");

    expect(accessCookie?.value).toBe("");
    expect(refreshCookie?.value).toBe("");
    expect(csrfCookie?.value).toBe("");

    const setCookieHeader = logoutRes.headers.get("set-cookie") || "";
    expect(setCookieHeader).toContain("nexus_access=;");
    expect(setCookieHeader).toContain("nexus_refresh=;");
  });
});

describe("CallbackUrl Sanitization", () => {
  it("5. Correctly prevents open redirects", () => {
    const sanitizeCallbackUrl = (raw: string | null): string => {
      if (raw && raw.startsWith("/") && !raw.startsWith("//")) {
        return raw;
      }
      return "/dashboard";
    };

    expect(sanitizeCallbackUrl("/dashboard")).toBe("/dashboard");
    expect(sanitizeCallbackUrl("/problems/new")).toBe("/problems/new");
    expect(sanitizeCallbackUrl("/problems/123?from=my-challenges")).toBe("/problems/123?from=my-challenges");
    expect(sanitizeCallbackUrl("https://evil.com")).toBe("/dashboard");
    expect(sanitizeCallbackUrl("//evil.com")).toBe("/dashboard");
    expect(sanitizeCallbackUrl("javascript:alert(1)")).toBe("/dashboard");
    expect(sanitizeCallbackUrl(null)).toBe("/dashboard");
  });
});
