import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { getSessionFromRequest, validateCsrfToken } from "@/lib/auth/session";
import { AccessTokenPayload } from "@/lib/auth/tokens";
import { ForbiddenError, UnauthorizedError, UserRole } from "@/lib/auth/rbac";

export type RequestContext = {
  requestId: string;
  session: AccessTokenPayload | null;
  ip: string;
  userAgent: string;
};

export function withRequestId(response: NextResponse, requestId: string): NextResponse {
  response.headers.set("X-Request-Id", requestId);
  return response;
}

export function apiError(
  code: string,
  message: string,
  status: number,
  requestId: string,
  details?: unknown,
  headers?: Record<string, string>
): NextResponse {
  const isProd = process.env.NODE_ENV === "production";
  if (status >= 500 || !isProd) {
    console.error(`[${requestId}] [${code}] ${message}`, details ?? "");
  }

  const res = NextResponse.json(
    {
      error: {
        code,
        message: status >= 500 && isProd ? "An internal server error occurred" : message,
        ...(details !== undefined && !isProd ? { details } : {}),
        requestId,
      },
    },
    { status, headers }
  );
  return withRequestId(res, requestId);
}

export function apiSuccess<T>(
  data: T,
  requestId: string,
  status = 200,
  pagination?: {
    limit: number;
    nextCursor?: string;
    hasMore: boolean;
    total?: number;
  }
): NextResponse {
  const res = NextResponse.json(
    {
      data,
      meta: {
        requestId,
        timestamp: new Date().toISOString(),
        ...(pagination ? { pagination } : {}),
      },
    },
    { status }
  );
  return withRequestId(res, requestId);
}

export function requireRole(session: AccessTokenPayload | null, roles: UserRole[]): AccessTokenPayload {
  if (!session) throw new UnauthorizedError();
  if (!roles.includes(session.role as UserRole)) {
    throw new ForbiddenError(`Requires one of roles: ${roles.join(", ")}`);
  }
  return session;
}

export function requireVerified(session: AccessTokenPayload | null): AccessTokenPayload {
  if (!session) throw new UnauthorizedError();
  if (session.status !== "active") {
    throw new ForbiddenError("Email verification is required to perform this action.");
  }
  return session;
}

export function requireOwnership(
  session: AccessTokenPayload | null,
  ownerId: string
): AccessTokenPayload {
  if (!session) throw new UnauthorizedError();
  if (session.role === "admin") return session;
  if (session.sub !== ownerId) {
    throw new ForbiddenError("You do not own this resource.");
  }
  return session;
}

type RouteHandler = (
  request: NextRequest,
  context: RequestContext,
  routeParams?: { params: Promise<Record<string, string>> }
) => Promise<NextResponse>;

export function withApiHandler(
  handler: RouteHandler,
  options: { requireCsrf?: boolean } = {}
) {
  return async (
    request: NextRequest,
    routeParams?: unknown
  ): Promise<NextResponse> => {
    const requestId = request.headers.get("x-request-id") || uuidv4();
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const userAgent = request.headers.get("user-agent") || "unknown";

    try {
      const session = await getSessionFromRequest(request);

      if (
        options.requireCsrf &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(request.method) &&
        session
      ) {
        if (!validateCsrfToken(request)) {
          return apiError("CSRF_INVALID", "Invalid or missing CSRF token", 403, requestId);
        }
      }

      const response = await handler(
        request,
        { requestId, session, ip, userAgent },
        routeParams as { params: Promise<Record<string, string>> } | undefined
      );
      return withRequestId(response, requestId);
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        return apiError("UNAUTHORIZED", error.message, 401, requestId);
      }
      if (error instanceof ForbiddenError) {
        return apiError("FORBIDDEN", error.message, 403, requestId);
      }
      if (error instanceof SyntaxError) {
        return apiError("BAD_REQUEST", "Invalid JSON payload", 400, requestId);
      }
      return apiError("INTERNAL_ERROR", "An unexpected error occurred", 500, requestId, error);
    }
  };
}
