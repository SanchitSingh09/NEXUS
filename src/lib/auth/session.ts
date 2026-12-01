import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { verifyAccessToken, type AccessTokenPayload } from "./jwt-edge";

const ACCESS_COOKIE = "nexus_access";
const REFRESH_COOKIE = "nexus_refresh";
const CSRF_COOKIE = "nexus_csrf";

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

export function setAuthCookies(
  response: NextResponse,
  accessToken: string,
  refreshToken: string,
  csrfToken: string,
  rememberMe = false
) {
  const accessMaxAge = 15 * 60; // 15 minutes
  const refreshMaxAge = rememberMe ? 30 * 24 * 60 * 60 : 7 * 24 * 60 * 60;

  response.cookies.set(ACCESS_COOKIE, accessToken, {
    ...COOKIE_OPTIONS,
    maxAge: accessMaxAge,
  });
  response.cookies.set(REFRESH_COOKIE, refreshToken, {
    ...COOKIE_OPTIONS,
    maxAge: refreshMaxAge,
  });
  response.cookies.set(CSRF_COOKIE, csrfToken, {
    ...COOKIE_OPTIONS,
    httpOnly: false, // CSRF token readable by JS for double-submit
    maxAge: refreshMaxAge,
  });
}

export function clearAuthCookies(response: NextResponse) {
  response.cookies.set(ACCESS_COOKIE, "", { ...COOKIE_OPTIONS, maxAge: 0 });
  response.cookies.set(REFRESH_COOKIE, "", { ...COOKIE_OPTIONS, maxAge: 0 });
  response.cookies.set(CSRF_COOKIE, "", { ...COOKIE_OPTIONS, httpOnly: false, maxAge: 0 });
  response.cookies.delete(ACCESS_COOKIE);
  response.cookies.delete(REFRESH_COOKIE);
  response.cookies.delete(CSRF_COOKIE);
}

export async function getSessionFromRequest(
  request: NextRequest
): Promise<AccessTokenPayload | null> {
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) return null;
  return verifyAccessToken(token);
}

export async function getSession(): Promise<AccessTokenPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE)?.value;
  if (!token) return null;
  return verifyAccessToken(token);
}

export function getRefreshToken(request: NextRequest): string | null {
  return request.cookies.get(REFRESH_COOKIE)?.value ?? null;
}

export function validateCsrfToken(request: NextRequest): boolean {
  const cookieCsrf = request.cookies.get(CSRF_COOKIE)?.value;
  const headerCsrf = request.headers.get("x-csrf-token");
  if (!cookieCsrf || !headerCsrf) return false;
  return cookieCsrf === headerCsrf;
}
