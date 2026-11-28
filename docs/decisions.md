# Architectural Decisions & Assumptions

## 1. Greenfield Implementation
- **Observation:** The repository directory `/Users/sanchitsingh/Desktop/NEXUS` was empty at the start of Phase 0.
- **Decision:** Scaffolded a clean Next.js App Router + TypeScript + Tailwind CSS v4 + Prisma + PostgreSQL stack while preserving the requested glassmorphism dark-slate visual design system.

## 2. Database & Constraints
- **Decision:** Used PostgreSQL 16 with Prisma ORM (`6.19.3`).
- **Reasoning:** Prisma 6 PSL does not natively emit `CHECK` constraints or PostgreSQL `GIN` full-text indexes, so we appended them directly to the generated SQL migration (`prisma/migrations/20261128080059_init/migration.sql`) rather than running ad-hoc manual SQL outside migrations.
- **Polymorphic Profiles (`ProfileSkill`, `Project`, `Match`, `ShortlistItem`, `TeamMember`):** Because `profile_id` references either `researcher_profiles` or `expert_profiles` depending on `profile_type`, we indexed `(profile_id, profile_type)` instead of adding conflicting dual-table foreign keys on a single column.

## 3. Repository Layer
- **Decision:** Placed data-access logic in `src/lib/repositories/*` so route handlers stay thin, validate inputs via Zod, and enforce RBAC/ownership consistently.

## 4. Authentication & Session Design
- **Decision:** Implemented stateless 15-minute JWT access tokens (`jose`, HS256) paired with stateful rotating refresh tokens (7-day or 30-day) stored as SHA-256 hashes in PostgreSQL `refresh_tokens`, both delivered via `httpOnly`, `SameSite=Lax` cookies (`Secure` in production).
- **CSRF:** Implemented double-submit CSRF cookie (`nexus_csrf`) validated against `x-csrf-token` header on mutating authenticated API calls.
- **Rate Limiting:** In-memory sliding/fixed-window rate limiter in Phase 0; documented for Redis replacement in multi-instance production.

## 5. File Uploads
- **Decision:** Uploads are stored outside the web root (`./uploads` by default) with UUID filenames, 10 MB limit, MIME allow-list, and a documented `scanFileForMalware` hook placeholder ready for ClamAV integration.
