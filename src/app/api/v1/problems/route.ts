import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma, ProblemStatus, ProblemUrgency } from "@prisma/client";
import prisma from "@/lib/db";
import { problemsRepository } from "@/lib/repositories/problems.repository";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { selectChallengeCoverImage } from "@/lib/challenges/cover-image-selector";

export const runtime = "nodejs";

const ALLOWED_STATUS = new Set(["draft", "submitted", "under_review", "matched", "in_progress", "resolved", "closed"]);
const ALLOWED_URGENCY = new Set(["low", "medium", "high", "critical"]);

const CreateProblemSchema = z
  .object({
    title: z.string().min(5, "Title must be at least 5 characters").max(200).trim(),
    description: z.string().min(20, "Description must be at least 20 characters").max(10000).trim(),
    domainSlug: z.string().optional(),
    domainId: z.string().uuid().optional(),
    subdomain: z.string().max(120).optional(),
    geography: z.string().max(120).optional(),
    urgency: z.enum(["low", "medium", "high", "critical"]).default("medium"),
    stakeholders: z.array(z.string().max(100)).max(15).default([]),
    visibility: z.enum(["public", "private"]).default("public"),
    status: z.enum(["draft", "submitted"]).default("submitted"),
    sdgNumbers: z.array(z.number().int().min(1).max(17)).max(17).default([]),
    structured: z.record(z.string(), z.unknown()).optional(),
    draftId: z.string().uuid().optional(),
    inputMethod: z.enum(["text", "image", "document", "voice"]).optional(),
  })
  .strict();

export const GET = withApiHandler(async (request: NextRequest, ctx) => {
  const { searchParams } = new URL(request.url);
  const domainSlug = searchParams.get("domain") ?? undefined;
  const subdomain = searchParams.get("subdomain")?.trim() || undefined;
  const statusParam = searchParams.get("status");
  const urgencyParam = searchParams.get("urgency");
  const sdgParam = searchParams.get("sdg");
  const sortParam = searchParams.get("sort");
  const search = searchParams.get("text") ?? searchParams.get("search") ?? undefined;
  const mine = searchParams.get("mine") === "true";
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") ?? "12"), 1), 50);
  const cursor = searchParams.get("cursor") ?? undefined;

  const status = statusParam && ALLOWED_STATUS.has(statusParam) ? (statusParam as ProblemStatus) : undefined;
  const urgency = urgencyParam && ALLOWED_URGENCY.has(urgencyParam) ? (urgencyParam as ProblemUrgency) : undefined;
  const sort = sortParam === "updated" || sortParam === "urgency" ? sortParam : "newest";
  const sdg = sdgParam ? parseInt(sdgParam) : undefined;
  const excludeDrafts = searchParams.get("excludeDrafts") === "true";

  if (mine && !ctx.session) {
    return apiError("UNAUTHORIZED", "Authentication required to view your challenges", 401, ctx.requestId);
  }

  const submitterId = mine ? ctx.session?.sub : undefined;
  const includePrivate = ctx.session?.role === "admin" || Boolean(submitterId);

  const result = await problemsRepository.list({
    domainSlug,
    subdomain,
    status,
    urgency,
    sdg: sdg && sdg >= 1 && sdg <= 17 ? sdg : undefined,
    search,
    sort,
    submitterId,
    includePrivate,
    excludeDrafts,
    limit,
    cursor,
  });

  const enriched = result.data.map((p) => {
    const coverImage = selectChallengeCoverImage({
      id: p.id,
      title: p.title,
      description: p.description,
      visibility: p.visibility,
      domainSlug: p.domain?.slug ?? null,
      domainName: p.domain?.name ?? null,
      subdomain: p.subdomain ?? null,
      geography: p.geography ?? null,
      stakeholders: p.stakeholders ?? [],
      structured: (p.structured as Record<string, unknown> | null) ?? null,
      publicAssets: null,
    });
    return {
      ...p,
      coverImage,
    };
  });

  return apiSuccess(enriched, ctx.requestId, 200, {
    limit,
    nextCursor: result.nextCursor,
    hasMore: result.hasMore,
    total: result.total,
  });
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireVerified(ctx.session);

    const body = await request.json();
    const parsed = CreateProblemSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid problem data", 400, ctx.requestId, parsed.error.flatten());
    }

    const { domainSlug, domainId: inputDomainId, structured, draftId, inputMethod, ...rest } = parsed.data;
    let domainId = inputDomainId;
    if (!domainId && domainSlug) {
      const domain = await prisma.domain.findUnique({ where: { slug: domainSlug } });
      if (!domain) {
        return apiError("VALIDATION_ERROR", "Invalid domain slug", 400, ctx.requestId);
      }
      domainId = domain.id;
    }

    let created;
    if (draftId) {
      const existingDraft = await prisma.problem.findUnique({ where: { id: draftId } });
      if (!existingDraft || existingDraft.submitterId !== session.sub) {
        return apiError("FORBIDDEN", "Invalid draft submission reference", 403, ctx.requestId);
      }
      created = await prisma.problem.update({
        where: { id: draftId },
        data: {
          title: rest.title,
          description: rest.description,
          domainId,
          subdomain: rest.subdomain,
          geography: rest.geography,
          urgency: rest.urgency,
          stakeholders: rest.stakeholders,
          visibility: rest.visibility,
          status: rest.status,
          inputMethod: inputMethod ?? existingDraft.inputMethod,
          originalText: existingDraft.originalText ?? rest.description,
          userConfirmedText: rest.description,
          processingStatus: rest.status === "submitted" ? "completed" : "draft",
          submittedAt: rest.status === "submitted" ? new Date() : null,
          structured: structured as Prisma.InputJsonValue | undefined,
        },
      });
      if (rest.sdgNumbers.length > 0) {
        await prisma.problemSdg.deleteMany({ where: { problemId: draftId } });
        await prisma.problemSdg.createMany({
          data: rest.sdgNumbers.map((sdgNumber) => ({ problemId: draftId, sdgNumber })),
          skipDuplicates: true,
        });
      }
    } else {
      created = await problemsRepository.create({
        ...rest,
        structured: structured as Prisma.InputJsonValue | undefined,
        domainId,
        submitterId: session.sub,
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: session.sub,
        action: "problem.create",
        entityType: "Problem",
        entityId: created.id,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      },
    });

    return apiSuccess(created, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
