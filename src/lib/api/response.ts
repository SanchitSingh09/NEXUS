import { NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";

export type ApiMeta = {
  requestId: string;
  timestamp: string;
  pagination?: {
    limit: number;
    nextCursor?: string;
    hasMore: boolean;
    total?: number;
  };
};

export type ApiSuccess<T> = {
  data: T;
  meta: ApiMeta;
};

export type ApiError = {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
};

export function createMeta(pagination?: ApiMeta["pagination"]): ApiMeta {
  return {
    requestId: uuidv4(),
    timestamp: new Date().toISOString(),
    pagination,
  };
}

export function successResponse<T>(
  data: T,
  status = 200,
  pagination?: ApiMeta["pagination"]
): NextResponse<ApiSuccess<T>> {
  return NextResponse.json(
    { data, meta: createMeta(pagination) },
    { status }
  );
}

export function errorResponse(
  code: string,
  message: string,
  status: number,
  details?: unknown
): NextResponse<ApiError> {
  const requestId = uuidv4();

  if (process.env.NODE_ENV !== "production" || status >= 500) {
    console.error(`[API Error] ${code}: ${message}`, details);
  }

  return NextResponse.json(
    {
      error: {
        code,
        message: status >= 500 && process.env.NODE_ENV === "production"
          ? "An internal server error occurred"
          : message,
        details: process.env.NODE_ENV !== "production" ? details : undefined,
        requestId,
      },
    },
    { status }
  );
}

export const Errors = {
  UNAUTHORIZED: () => errorResponse("UNAUTHORIZED", "Authentication required", 401),
  FORBIDDEN: () => errorResponse("FORBIDDEN", "You do not have permission to perform this action", 403),
  NOT_FOUND: (resource = "Resource") => errorResponse("NOT_FOUND", `${resource} not found`, 404),
  VALIDATION: (details: unknown) => errorResponse("VALIDATION_ERROR", "Invalid request data", 400, details),
  RATE_LIMITED: (retryAfterMs: number) =>
    errorResponse("RATE_LIMITED", "Too many requests. Please try again later.", 429, {
      retryAfterMs,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    }),
  INTERNAL: (error?: unknown) => errorResponse("INTERNAL_ERROR", "An unexpected error occurred", 500, error),
  CONFLICT: (message: string) => errorResponse("CONFLICT", message, 409),
};
