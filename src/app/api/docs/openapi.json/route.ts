import { NextResponse } from "next/server";

const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "NEXUS Match API",
    version: "1.0.0",
    description:
      "REST API for NEXUS Match — crowdsourcing societal challenges and connecting them with academic researchers and industry experts.",
  },
  servers: [{ url: "/api/v1", description: "API v1" }],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "nexus_access",
      },
      csrfHeader: {
        type: "apiKey",
        in: "header",
        name: "x-csrf-token",
      },
    },
    schemas: {
      Meta: {
        type: "object",
        properties: {
          requestId: { type: "string", format: "uuid" },
          timestamp: { type: "string", format: "date-time" },
          pagination: {
            type: "object",
            properties: {
              limit: { type: "integer" },
              nextCursor: { type: "string" },
              hasMore: { type: "boolean" },
              total: { type: "integer" },
            },
          },
        },
      },
      ErrorEnvelope: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string" },
              message: { type: "string" },
              requestId: { type: "string" },
            },
          },
        },
      },
    },
  },
  paths: {
    "/health": { get: { summary: "Liveness probe", tags: ["System"], responses: { "200": { description: "OK" } } } },
    "/ready": { get: { summary: "Readiness probe (DB check)", tags: ["System"], responses: { "200": { description: "Ready" }, "503": { description: "Unavailable" } } } },
    "/stats": { get: { summary: "Platform statistics", tags: ["System"], responses: { "200": { description: "Counts of problems, researchers, experts, institutions" } } } },
    "/auth/signup": { post: { summary: "Register account", tags: ["Auth"], responses: { "201": { description: "Created" }, "400": { description: "Validation error" }, "409": { description: "Email exists" } } } },
    "/auth/login": { post: { summary: "Sign in with email & password", tags: ["Auth"], responses: { "200": { description: "Signed in" }, "401": { description: "Invalid credentials" }, "429": { description: "Rate limited" } } } },
    "/auth/logout": { post: { summary: "Sign out (current or ?all=true)", tags: ["Auth"], responses: { "200": { description: "Signed out" } } } },
    "/auth/refresh": { post: { summary: "Rotate refresh token", tags: ["Auth"], responses: { "200": { description: "Refreshed" }, "401": { description: "Invalid or reused token" } } } },
    "/auth/verify-email": { post: { summary: "Verify email token", tags: ["Auth"], responses: { "200": { description: "Verified" } } } },
    "/auth/forgot-password": { post: { summary: "Request password reset link", tags: ["Auth"], responses: { "200": { description: "Sent if exists" }, "429": { description: "Rate limited" } } } },
    "/auth/reset-password": { post: { summary: "Reset password with token", tags: ["Auth"], responses: { "200": { description: "Password reset" } } } },
    "/auth/change-password": { post: { summary: "Change password (authenticated)", tags: ["Auth"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "200": { description: "Updated" } } } },
    "/auth/change-email": { post: { summary: "Change email (re-verification required)", tags: ["Auth"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "200": { description: "Updated" } } } },
    "/auth/account": { delete: { summary: "Soft-delete and anonymise account", tags: ["Auth"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "200": { description: "Deleted" } } } },
    "/auth/me": { get: { summary: "Current authenticated user", tags: ["Auth"], security: [{ cookieAuth: [] }], responses: { "200": { description: "User profile" }, "401": { description: "Unauthorized" } } } },
    "/domains": { get: { summary: "List domains", tags: ["Taxonomy"], responses: { "200": { description: "List of domains" } } } },
    "/domains/{slug}": { get: { summary: "Get domain detail", tags: ["Taxonomy"], parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Domain detail" }, "404": { description: "Not found" } } } },
    "/sdgs": { get: { summary: "List 17 UN SDGs", tags: ["Taxonomy"], responses: { "200": { description: "List of SDGs" } } } },
    "/skills": { get: { summary: "List skills", tags: ["Taxonomy"], responses: { "200": { description: "List of skills" } } } },
    "/institutions": { get: { summary: "List institutions", tags: ["Taxonomy"], responses: { "200": { description: "List of institutions" } } } },
    "/researchers": { get: { summary: "List researchers (cursor paginated)", tags: ["Profiles"], parameters: [{ name: "search", in: "query", schema: { type: "string" } }, { name: "availability", in: "query", schema: { type: "string" } }, { name: "skill", in: "query", schema: { type: "string" } }, { name: "limit", in: "query", schema: { type: "integer" } }, { name: "cursor", in: "query", schema: { type: "string" } }], responses: { "200": { description: "Paginated researchers" } } } },
    "/researchers/{id}": { get: { summary: "Researcher detail", tags: ["Profiles"], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Researcher profile" } } }, patch: { summary: "Update own researcher profile", tags: ["Profiles"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "200": { description: "Updated" } } } },
    "/experts": { get: { summary: "List industry experts (cursor paginated)", tags: ["Profiles"], responses: { "200": { description: "Paginated experts" } } } },
    "/experts/{id}": { get: { summary: "Expert detail", tags: ["Profiles"], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Expert profile" } } }, patch: { summary: "Update own expert profile", tags: ["Profiles"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "200": { description: "Updated" } } } },
    "/problems": {
      get: { summary: "List problems with filters & cursor pagination", tags: ["Problems"], parameters: [{ name: "domain", in: "query", schema: { type: "string" } }, { name: "status", in: "query", schema: { type: "string" } }, { name: "urgency", in: "query", schema: { type: "string" } }, { name: "sdg", in: "query", schema: { type: "integer" } }, { name: "text", in: "query", schema: { type: "string" } }, { name: "limit", in: "query", schema: { type: "integer" } }, { name: "cursor", in: "query", schema: { type: "string" } }], responses: { "200": { description: "Paginated problems" } } },
      post: { summary: "Submit a new societal problem", tags: ["Problems"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "201": { description: "Created" }, "403": { description: "Unverified account" } } },
    },
    "/problems/{id}": {
      get: { summary: "Get problem detail", tags: ["Problems"], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Problem detail" } } },
      patch: { summary: "Update own problem (or moderate as admin)", tags: ["Problems"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "200": { description: "Updated" } } },
      delete: { summary: "Delete own problem", tags: ["Problems"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "200": { description: "Deleted" } } },
    },
    "/publications": { get: { summary: "List publications", tags: ["Profiles"], responses: { "200": { description: "OK" } } }, post: { summary: "Add publication", tags: ["Profiles"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "201": { description: "Created" } } } },
    "/projects": { get: { summary: "List projects", tags: ["Profiles"], responses: { "200": { description: "OK" } } }, post: { summary: "Add project", tags: ["Profiles"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "201": { description: "Created" } } } },
    "/matches": { get: { summary: "List matches", tags: ["Matching"], security: [{ cookieAuth: [] }], responses: { "200": { description: "OK" } } } },
    "/matches/{id}": { patch: { summary: "Accept/reject match", tags: ["Matching"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "200": { description: "Updated" } } } },
    "/shortlists": { get: { summary: "List shortlists", tags: ["Matching"], security: [{ cookieAuth: [] }], responses: { "200": { description: "OK" } } }, post: { summary: "Create shortlist", tags: ["Matching"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "201": { description: "Created" } } } },
    "/teams": { get: { summary: "List teams", tags: ["Matching"], security: [{ cookieAuth: [] }], responses: { "200": { description: "OK" } } }, post: { summary: "Create team", tags: ["Matching"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "201": { description: "Created" } } } },
    "/feedback-events": { post: { summary: "Log match feedback event", tags: ["Matching"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "201": { description: "Created" } } } },
    "/notifications": { get: { summary: "List user notifications", tags: ["Notifications"], security: [{ cookieAuth: [] }], responses: { "200": { description: "OK" } } } },
    "/notifications/{id}": { patch: { summary: "Mark notification as read", tags: ["Notifications"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "200": { description: "Updated" } } } },
    "/uploads": { post: { summary: "Upload attachment", tags: ["System"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "201": { description: "Uploaded" } } } },
    "/users": { get: { summary: "List all users (admin)", tags: ["Admin"], security: [{ cookieAuth: [] }], responses: { "200": { description: "OK" }, "403": { description: "Forbidden" } } } },
    "/users/{id}": { patch: { summary: "Update user role/status (admin)", tags: ["Admin"], security: [{ cookieAuth: [], csrfHeader: [] }], responses: { "200": { description: "Updated" }, "403": { description: "Forbidden" } } } },
    "/audit-log": { get: { summary: "List security audit logs (admin)", tags: ["Admin"], security: [{ cookieAuth: [] }], responses: { "200": { description: "OK" }, "403": { description: "Forbidden" } } } },
  },
};

export async function GET() {
  return NextResponse.json(openApiSpec);
}
