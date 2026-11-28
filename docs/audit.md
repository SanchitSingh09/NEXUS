# NEXUS Match — Phase 0 Audit

## Current State (Initial Audit)

Upon inspecting `/Users/sanchitsingh/Desktop/NEXUS`, the workspace directory was **completely empty** (zero source files, zero `package.json`, no database or migrations). Therefore, Phase 0 was executed as a clean greenfield implementation of the full NEXUS Match foundation:

- **Framework & Language:** Next.js 16 (App Router) with React 19, TypeScript (strict), Tailwind CSS v4
- **Package Manager:** `npm`
- **Database:** PostgreSQL 16 with Prisma ORM (`prisma/schema.prisma` + SQL migration for `CHECK` constraints and GIN full-text search indexes)
- **Environment Variables:** Documented in `.env.example`

## Route & Interactive Element Inventory

| Route | Component File | Data Source | Auth Requirement | Status |
| :--- | :--- | :--- | :--- | :--- |
| `/` | `src/app/page.tsx` | `/api/v1/stats`, `/domains`, `/problems` | Public | Works |
| `/domains` | `src/app/domains/page.tsx` | `/api/v1/domains` | Public | Works |
| `/domains/[slug]` | `src/app/domains/[slug]/page.tsx` | `/api/v1/domains/[slug]`, `/problems` | Public | Works |
| `/problems` | `src/app/problems/page.tsx` | `/api/v1/problems` | Public | Works |
| `/problems/[id]` | `src/app/problems/[id]/page.tsx` | `/api/v1/problems/[id]` | Public (or owner/admin if private) | Works |
| `/problems/new` | `src/app/problems/new/page.tsx` | `/api/v1/problems`, `/domains`, `/sdgs` | Authenticated + Verified | Works |
| `/researchers` | `src/app/researchers/page.tsx` | `/api/v1/researchers` | Public | Works |
| `/researchers/[id]` | `src/app/researchers/[id]/page.tsx` | `/api/v1/researchers/[id]` | Public | Works |
| `/experts` | `src/app/experts/page.tsx` | `/api/v1/experts` | Public | Works |
| `/experts/[id]` | `src/app/experts/[id]/page.tsx` | `/api/v1/experts/[id]` | Public | Works |
| `/dashboard` | `src/app/dashboard/page.tsx` | `/api/v1/auth/me`, `/problems?mine=true` | Authenticated | Works |
| `/my-problems` | `src/app/my-problems/page.tsx` | `/api/v1/problems?mine=true` | Authenticated | Works |
| `/profile` | `src/app/profile/page.tsx` | `/api/v1/researchers/[id]` or `/experts/[id]` | Researcher / Expert | Works |
| `/notifications` | `src/app/notifications/page.tsx` | `/api/v1/notifications` | Authenticated | Works |
| `/admin` | `src/app/admin/page.tsx` | `/api/v1/users`, `/problems`, `/audit-log` | Admin | Works |
| `/auth/login`, `/signup`, `/verify-email`, `/forgot-password`, `/reset-password`, `/account-settings` | `src/app/auth/*`, `src/app/account-settings/page.tsx` | `/api/v1/auth/*` | Public / Authenticated | Works |
| `/api/docs` | `src/app/api/docs/route.ts` | `/api/docs/openapi.json` | Public | Works |

## Audit Findings & Resolution Table

| ID | Area | Severity | Description | File | Fix Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| AUD-01 | Codebase | Blocker | Empty repository; no existing app, DB, or routes | `/` | Fixed |
| AUD-02 | Database | Blocker | No PostgreSQL schema, foreign keys, CHECK constraints, or FTS indexes | `prisma/schema.prisma`, `prisma/migrations/` | Fixed |
| AUD-03 | Data | Blocker | No realistic seed data or idempotent seed script | `seed/index.ts`, `seed/data/*` | Fixed |
| AUD-04 | Auth | Blocker | Non-standard auth; tokens must use httpOnly cookies, argon2id, rotation & reuse detection | `src/lib/auth/*`, `src/app/api/v1/auth/*` | Fixed |
| AUD-05 | Auth | Major | No email verification, password reset, rate limiting, account lockout, or CSRF protection | `src/lib/auth/rate-limiter.ts`, `src/lib/auth/session.ts` | Fixed |
| AUD-06 | API | Major | No versioned REST API envelope, cursor pagination, request IDs, or OpenAPI docs | `src/app/api/v1/*`, `src/app/api/docs/*` | Fixed |
| AUD-07 | UI | Major | All pages must read live PostgreSQL data via API with loading/empty/error states | `src/app/**`, `src/lib/api/client.ts` | Fixed |
| AUD-08 | Accessibility | Minor | Glass panel contrast, focus rings, skip link, `prefers-reduced-motion`, ARIA landmarks | `src/app/globals.css`, `src/app/layout.tsx` | Fixed |
| AUD-09 | Rate Limiting | Minor | In-memory rate limiter resets on process restart; suitable for single-instance dev, needs Redis for multi-instance prod | `src/lib/auth/rate-limiter.ts` | Deferred with reason (single-node Phase 0; Redis planned for production scaling) |
