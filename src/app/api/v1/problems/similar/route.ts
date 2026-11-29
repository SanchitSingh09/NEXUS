import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireVerified(ctx.session);
    const body = (await request.json().catch(() => null)) as {
      sourceProblemId?: string | null;
      title?: string;
      description?: string;
      canonicalText?: string | null;
      domain?: string | null;
      subdomain?: string | null;
      geography?: string | null;
      stakeholders?: string[];
      requiredSkills?: string[];
      sdgTags?: number[];
      desiredOutcome?: string | null;
      useLlmComparison?: boolean;
    } | null;

    if (!body?.description || body.description.trim().length < 15) {
      return apiError(
        "VALIDATION_ERROR",
        "Provide at least 15 characters in your challenge description to check for related challenges.",
        400,
        ctx.requestId
      );
    }

    if (body.sourceProblemId) {
      const src = await prisma.problem.findUnique({
        where: { id: body.sourceProblemId },
        select: { id: true, submitterId: true },
      });
      if (!src) return apiError("NOT_FOUND", "Source challenge not found", 404, ctx.requestId);
      if (session.role !== "admin" && src.submitterId !== session.sub) {
        return apiError("FORBIDDEN", "Access denied", 403, ctx.requestId);
      }
    }

    const actor = await prisma.user.findUnique({
      where: { id: session.sub },
      select: { organisationId: true },
    });

    // Strictly enforce visibility & non-deleted status on the backend
    const eligible = await prisma.problem.findMany({
      where: {
        deletedAt: null,
        status: { not: "draft" },
        ...(body.sourceProblemId ? { id: { not: body.sourceProblemId } } : {}),
        OR: [
          { visibility: "public" },
          { submitterId: session.sub },
          ...(actor?.organisationId
            ? [{ visibility: "organisation_only" as const, organisationId: actor.organisationId }]
            : []),
          {
            visibility: "restricted_collaboration" as const,
            collaborators: { some: { userId: session.sub, status: "accepted" } },
          },
        ],
      },
      orderBy: { updatedAt: "desc" },
      take: 60,
      select: {
        id: true,
        title: true,
        description: true,
        normalizedText: true,
        subdomain: true,
        geography: true,
        stakeholders: true,
        urgency: true,
        visibility: true,
        evaluationSet: true,
        structured: true,
        createdAt: true,
        domain: { select: { name: true, slug: true } },
        sdgs: { select: { sdgNumber: true } },
      },
    });

    const candidates = eligible.map((p) => {
      const st = (p.structured as Record<string, unknown> | null) || {};
      const finalVals = (st.final_values as Record<string, unknown> | undefined) || {};
      const skills = Array.isArray(finalVals.required_skills)
        ? (finalVals.required_skills as string[])
        : [];
      const desiredOutcome =
        typeof finalVals.desired_outcome === "string" ? finalVals.desired_outcome : null;

      return {
        problem_id: p.id,
        title: p.title,
        description: p.description,
        canonical_text: p.normalizedText,
        domain: p.domain?.name || p.domain?.slug || null,
        subdomain: p.subdomain,
        geography: p.geography,
        stakeholders: p.stakeholders,
        required_skills: skills,
        sdg_tags: p.sdgs.map((s) => s.sdgNumber),
        desired_outcome: desiredOutcome,
        urgency: p.urgency,
        visibility: p.visibility,
        created_at: p.createdAt.toISOString(),
        is_demonstration: Boolean(p.evaluationSet),
      };
    });

    const resp = await fetch(`${AI_URL}/ai/v1/similarity/challenges`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Token": AI_SECRET,
        "X-Request-ID": ctx.requestId,
      },
      body: JSON.stringify({
        source_problem_id: body.sourceProblemId || null,
        title: body.title || "",
        description: body.description,
        canonical_text: body.canonicalText || null,
        domain: body.domain || null,
        subdomain: body.subdomain || null,
        geography: body.geography || null,
        stakeholders: body.stakeholders || [],
        required_skills: body.requiredSkills || [],
        sdg_tags: body.sdgTags || [],
        desired_outcome: body.desiredOutcome || null,
        candidates,
        max_results: 5,
        use_llm_comparison: body.useLlmComparison ?? true,
      }),
      signal: AbortSignal.timeout(45_000),
    });

    const json = (await resp.json().catch(() => null)) as {
      matches?: Array<Record<string, unknown>>;
      [key: string]: unknown;
    } | null;

    if (!resp.ok || !json) {
      return apiError(
        "AI_UNAVAILABLE",
        "Similar challenge discovery is temporarily unavailable. You can still submit your challenge.",
        resp.status || 502,
        ctx.requestId
      );
    }

    // Persist discovered relationships idempotently when sourceProblemId is present
    if (body.sourceProblemId && Array.isArray(json.matches)) {
      const enriched = await Promise.all(
        json.matches.map(async (m) => {
          const rType = String(m.relationship_type || "");
          if (rType === "unrelated" || rType === "insufficient_evidence") {
            return m;
          }
          const savedRel = await prisma.challengeRelationship.upsert({
            where: {
              sourceProblemId_targetProblemId: {
                sourceProblemId: body.sourceProblemId!,
                targetProblemId: String(m.target_problem_id),
              },
            },
            update: {
              relationshipType: rType,
              comparisonVersion: String(json.comparison_version || "8.0.0"),
              discoveryMethod: String(m.discovery_method || "hybrid_semantic_structured"),
              explanation: (m.explanation as object) || {},
              comparisonRows: (m.comparison_rows as object) || [],
            },
            create: {
              sourceProblemId: body.sourceProblemId!,
              targetProblemId: String(m.target_problem_id),
              relationshipType: rType,
              comparisonVersion: String(json.comparison_version || "8.0.0"),
              discoveryMethod: String(m.discovery_method || "hybrid_semantic_structured"),
              explanation: (m.explanation as object) || {},
              comparisonRows: (m.comparison_rows as object) || [],
            },
            select: { id: true, reviewStatus: true },
          });
          return { ...m, relationship_id: savedRel.id, review_status: savedRel.reviewStatus };
        })
      );
      json.matches = enriched;
    }

    return apiSuccess(json, ctx.requestId);
  },
  { requireCsrf: true }
);
