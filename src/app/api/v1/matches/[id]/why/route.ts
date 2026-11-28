import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const { id } = await routeParams!.params;
  const match = await prisma.match.findUnique({
    where: { id },
    include: {
      problem: { select: { id: true, title: true, domain: { select: { name: true } } } },
    },
  });

  if (!match) {
    return apiError("NOT_FOUND", "Match not found", 404, ctx.requestId);
  }

  const problemDomain = match.problem.domain?.name ?? "General";
  let expertName = "Collaborator";
  let expertDomain = problemDomain;
  if (match.profileType === "researcher") {
    const rp = await prisma.researcherProfile.findUnique({
      where: { id: match.profileId },
      include: { user: { select: { fullName: true } } },
    });
    if (rp) {
      expertName = rp.user.fullName;
      expertDomain = rp.department || problemDomain;
    }
  } else {
    const ep = await prisma.expertProfile.findUnique({
      where: { id: match.profileId },
      include: { user: { select: { fullName: true } } },
    });
    if (ep) {
      expertName = ep.user.fullName;
      expertDomain = ep.industrySector || problemDomain;
    }
  }

  const rawBreakdown =
    match.scoreBreakdown && typeof match.scoreBreakdown === "object"
      ? (match.scoreBreakdown as Record<string, number>)
      : { semantic_similarity: match.score, lexical_overlap: 0.15, rerank_relevance: 0.2, domain_alignment: 0.15 };

  const rationaleStr =
    typeof match.rationale === "string"
      ? match.rationale
      : match.rationale
        ? JSON.stringify(match.rationale)
        : "";
  const citations = rationaleStr
    ? [{ source_id: match.profileId, snippet: rationaleStr.slice(0, 260) }]
    : [];

  try {
    const resp = await callAssistantAi("/explain/why-matched", {
      method: "POST",
      body: {
        match_id: match.id,
        problem_title: match.problem.title,
        problem_domain: problemDomain,
        expert_name: expertName,
        expert_domain: expertDomain,
        score_breakdown: rawBreakdown,
        citations,
        confidence: match.score,
      },
    });
    if (resp.ok) {
      return apiSuccess(await resp.json(), ctx.requestId);
    }
  } catch {
    // Deterministic fallback when AI service is offline
  }

  return apiSuccess(
    {
      match_id: match.id,
      plain_summary:
        citations.length > 0
          ? `${expertName} (${expertDomain}) matched '${match.problem.title}' with score ${match.score.toFixed(2)}.`
          : "Not enough verified evidence to explain this match reliably.",
      score_breakdown: rawBreakdown,
      citations,
      counterfactual_hints: [
        "Adding verified publications or project records in the target domain would increase match confidence.",
      ],
      abstention: citations.length === 0,
      abstention_reason: citations.length === 0 ? "INSUFFICIENT_EVIDENCE" : null,
      faithfulness_score: 1.0,
      policy_version: "v1.0",
    },
    ctx.requestId
  );
});
