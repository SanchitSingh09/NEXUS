import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiError, apiSuccess, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const searchBuckets = new Map<string, { count: number; resetAt: number }>();
function checkSearchLimit(userId: string): boolean {
  const now = Date.now();
  let b = searchBuckets.get(userId);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + 60_000 };
    searchBuckets.set(userId, b);
  }
  b.count += 1;
  return b.count <= 30;
}

const SearchSchema = z
  .object({
    problem_id: z.string().uuid().optional(),
    query: z.string().min(3).max(2000).optional(),
    k: z.number().int().min(1).max(50).optional().default(10),
    mode: z.enum(["semantic", "keyword", "hybrid"]).optional().default("hybrid"),
    filters: z
      .object({
        domains: z.array(z.string()).optional(),
        sdg_tags: z.array(z.number().int()).optional(),
        profile_types: z.array(z.enum(["researcher", "expert"])).optional(),
        availability: z.array(z.enum(["open", "limited", "closed"])).optional(),
        countries: z.array(z.string()).optional(),
        regions: z.array(z.string()).optional(),
        min_year: z.number().int().optional(),
        languages: z.array(z.string()).optional(),
      })
      .optional(),
    include_evidence: z.boolean().optional().default(true),
    explain: z.boolean().optional().default(false),
  })
  .strict();

async function databaseFallbackSearch(queryText: string, k: number) {
  const terms = queryText
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 6);

  const [researchers, experts] = await Promise.all([
    prisma.researcherProfile.findMany({
      where: {
        discoverable: true,
        availability: { in: ["open", "limited"] },
        ...(terms.length > 0
          ? {
              OR: terms.map((t) => ({ bio: { contains: t, mode: "insensitive" as const } })),
            }
          : {}),
      },
      take: k,
      include: {
        user: { select: { fullName: true, avatarUrl: true } },
        institution: { select: { name: true, country: true, city: true } },
      },
    }),
    prisma.expertProfile.findMany({
      where: {
        discoverable: true,
        availability: { in: ["open", "limited"] },
        ...(terms.length > 0
          ? {
              OR: terms.map((t) => ({ bio: { contains: t, mode: "insensitive" as const } })),
            }
          : {}),
      },
      take: k,
      include: {
        user: { select: { fullName: true, avatarUrl: true } },
        institution: { select: { name: true, country: true, city: true } },
      },
    }),
  ]);

  const combined = [
    ...researchers.map((r) => ({
      profile_id: r.id,
      profile_type: "researcher" as const,
      full_name: r.user.fullName,
      avatar_url: r.user.avatarUrl,
      headline: r.title,
      subtitle: r.department,
      institution_name: r.institution?.name ?? null,
      country: r.institution?.country ?? null,
      city: r.institution?.city ?? null,
      availability: r.availability,
      score: 0.5,
      rank: 0,
      low_evidence: true,
      supporting_chunks: r.bio
        ? [{ chunk_id: `db-${r.id}`, source_type: "bio", source_id: `profile:${r.id}`, text_snippet: r.bio.slice(0, 300), highlights: [], bm25_terms: terms }]
        : [],
      matched_keywords: terms,
    })),
    ...experts.map((e) => ({
      profile_id: e.id,
      profile_type: "expert" as const,
      full_name: e.user.fullName,
      avatar_url: e.user.avatarUrl,
      headline: e.jobTitle,
      subtitle: e.industrySector,
      institution_name: e.institution?.name ?? null,
      country: e.institution?.country ?? null,
      city: e.institution?.city ?? null,
      availability: e.availability,
      score: 0.5,
      rank: 0,
      low_evidence: true,
      supporting_chunks: e.bio
        ? [{ chunk_id: `db-${e.id}`, source_type: "bio", source_id: `profile:${e.id}`, text_snippet: e.bio.slice(0, 300), highlights: [], bm25_terms: terms }]
        : [],
      matched_keywords: terms,
    })),
  ].slice(0, k);

  return {
    results: combined.map((c, idx) => ({ ...c, rank: idx + 1 })),
    meta: {
      mode: "database_keyword",
      k,
      took_ms: 5,
      fallback: true,
      under_filled: combined.length < k,
    },
  };
}

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    if (!checkSearchLimit(session.sub)) {
      return apiError("RATE_LIMITED", "Search rate limit exceeded (30/min)", 429, ctx.requestId);
    }

    const body = await request.json();
    const parsed = SearchSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid search request", 400, ctx.requestId, parsed.error.flatten());
    }

    let fallbackQuery = parsed.data.query || "";
    if (parsed.data.problem_id) {
      const prob = await prisma.problem.findUnique({ where: { id: parsed.data.problem_id } });
      if (!prob) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
      if (session.role !== "admin" && prob.submitterId !== session.sub) {
        return apiError("FORBIDDEN", "You can only run problem-based search for your own problems", 403, ctx.requestId);
      }
      fallbackQuery = `${prob.title} ${prob.description}`;
    } else if (!fallbackQuery) {
      return apiError("VALIDATION_ERROR", "Either problem_id or query is required", 400, ctx.requestId);
    }

    // Exclude requester's own profile if they have one
    const [rp, ep] = await Promise.all([
      prisma.researcherProfile.findUnique({ where: { userId: session.sub }, select: { id: true } }),
      prisma.expertProfile.findUnique({ where: { userId: session.sub }, select: { id: true } }),
    ]);
    const requesterProfileId = rp?.id || ep?.id || null;

    const baseUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
    const secret = process.env.AI_SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";
    const started = Date.now();

    try {
      const res = await fetch(`${baseUrl}/ai/v1/search/profiles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": secret,
          "X-Request-ID": ctx.requestId,
        },
        body: JSON.stringify({ ...parsed.data, requester_profile_id: requesterProfileId }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        if (res.status >= 500) {
          const fb = await databaseFallbackSearch(fallbackQuery, parsed.data.k);
          return apiSuccess(fb, ctx.requestId);
        }
        const errJson = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
        return apiError(errJson?.error?.code || "SEARCH_ERROR", errJson?.error?.message || "Search failed", res.status, ctx.requestId);
      }

      const data = await res.json();
      await prisma.aiRequest
        .create({
          data: {
            endpoint: "/ai/v1/search/profiles",
            model: `${parsed.data.mode}:${data?.meta?.embedding_model || "bge"}`,
            latencyMs: Date.now() - started,
            status: "ok",
            userId: session.sub,
          },
        })
        .catch(() => {});

      return apiSuccess(data, ctx.requestId);
    } catch {
      const fb = await databaseFallbackSearch(fallbackQuery, parsed.data.k);
      return apiSuccess(fb, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
