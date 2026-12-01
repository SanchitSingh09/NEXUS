export class ApiClientError extends Error {
  code: string;
  status: number;
  requestId?: string;
  details?: unknown;

  constructor(message: string, code: string, status: number, requestId?: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.requestId = requestId;
    this.details = details;
  }
}

export type PaginationMeta = {
  limit: number;
  nextCursor?: string;
  hasMore: boolean;
  total?: number;
};

export type ApiResponse<T> = {
  data: T;
  meta: {
    requestId: string;
    timestamp: string;
    pagination?: PaginationMeta;
  };
};

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : null;
}

let inFlightRefreshPromise: Promise<boolean> | null = null;

async function requestTokenRefresh(): Promise<boolean> {
  if (!inFlightRefreshPromise) {
    inFlightRefreshPromise = fetch("/api/v1/auth/refresh", {
      method: "POST",
      credentials: "include",
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        inFlightRefreshPromise = null;
      });
  }
  return inFlightRefreshPromise;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<ApiResponse<T>> {
  const url = path.startsWith("/api/") ? path : `/api/v1${path}`;
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});

  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const csrf = getCookie("nexus_csrf");
    if (csrf) headers.set("x-csrf-token", csrf);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });

  if (res.status === 401 && retryOn401 && !url.includes("/auth/refresh") && !url.includes("/auth/login")) {
    const refreshed = await requestTokenRefresh();
    if (refreshed) {
      return request<T>(path, options, false);
    }
  }

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const err = json?.error;
    throw new ApiClientError(
      err?.message || `Request failed with status ${res.status}`,
      err?.code || "HTTP_ERROR",
      res.status,
      err?.requestId || res.headers.get("X-Request-Id") || undefined,
      err?.details
    );
  }

  return json as ApiResponse<T>;
}

export const apiClient = {
  get: <T>(path: string, init?: { signal?: AbortSignal }) =>
    request<T>(path, { method: "GET", signal: init?.signal }),
  post: <T>(path: string, body?: unknown, init?: { signal?: AbortSignal }) =>
    request<T>(path, {
      method: "POST",
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
      signal: init?.signal,
    }),
  put: <T>(path: string, body?: unknown, init?: { signal?: AbortSignal }) =>
    request<T>(path, {
      method: "PUT",
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: init?.signal,
    }),
  patch: <T>(path: string, body?: unknown, init?: { signal?: AbortSignal }) =>
    request<T>(path, {
      method: "PATCH",
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: init?.signal,
    }),
  delete: <T>(path: string, body?: unknown, init?: { signal?: AbortSignal }) =>
    request<T>(path, {
      method: "DELETE",
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: init?.signal,
    }),
};
