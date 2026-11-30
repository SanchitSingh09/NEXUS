"use client";

import React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, BookmarkCheck, Calendar, ChevronRight, Globe2, Shield, Sparkles, Users } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { useAuth } from "@/components/auth/AuthProvider";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";
import { RelatedChallengesPanel } from "@/components/submissions/RelatedChallengesPanel";
import { CollaborationRequestButton } from "@/components/collaborators/CollaborationRequestButton";

const HowNexusReadsPanel = dynamic(
  () => import("@/components/ai/HowNexusReadsPanel").then((m) => m.HowNexusReadsPanel),
  { ssr: false }
);
const ProblemBreakdownCard = dynamic(
  () => import("@/components/ai/ProblemBreakdownCard").then((m) => m.ProblemBreakdownCard),
  { ssr: false }
);
const FindCollaboratorsPanel = dynamic(
  () => import("@/components/search/FindCollaboratorsPanel").then((m) => m.FindCollaboratorsPanel),
  { ssr: false }
);
const MatchesTabPanel = dynamic(
  () => import("@/components/matches/MatchesTabPanel").then((m) => m.MatchesTabPanel),
  { ssr: false }
);
const MatchAssistantPanel = dynamic(
  () => import("@/components/assistant/MatchAssistantPanel").then((m) => m.MatchAssistantPanel),
  { ssr: false }
);
const TeamBuilderPanel = dynamic(
  () => import("@/components/teams/TeamBuilderPanel").then((m) => m.TeamBuilderPanel),
  { ssr: false }
);
const ShortlistTabPanel = dynamic(
  () => import("@/components/shortlist/ShortlistTabPanel").then((m) => m.ShortlistTabPanel),
  { ssr: false }
);
const AI_ENABLED = process.env.NEXT_PUBLIC_AI_FEATURES_ENABLED !== "false";

type StructuredAnalysis = {
  central_problem?: string;
  central_societal_problem?: string;
  summary?: string;
  root_causes?: string[];
  underlying_causes?: string[];
  secondary_domains?: string[];
  research_areas?: string[];
  skills_needed?: string[];
  required_expertise?: string[];
  desired_outcome?: string;
  research_objectives?: string[];
  missing_information?: string[];
};

type ProblemDetail = {
  id: string;
  title: string;
  description: string;
  originalText?: string | null;
  userConfirmedText?: string | null;
  subdomain?: string | null;
  geography?: string | null;
  urgency: string;
  status: string;
  visibility?: string;
  stakeholders: string[];
  createdAt: string;
  updatedAt?: string;
  submittedAt?: string | null;
  structured?: StructuredAnalysis | null;
  domain?: { slug: string; name: string; icon?: string | null } | null;
  submitter?: { id: string; fullName: string; role: string } | null;
  sdgs: Array<{ sdg: { number: number; name: string } }>;
  matches: Array<{ id: string; profileId: string; profileType: string; score: number; status: string }>;
};

function asStringList(val: unknown): string[] {
  return Array.isArray(val) ? val.filter((v): v is string => typeof v === "string" && v.trim().length > 0) : [];
}

export default function ProblemDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { data, loading, error, refetch } = useApiQuery<ProblemDetail>(`/problems/${params.id}`);

  const fromMyChallenges = searchParams.get("from") === "my-challenges";

  return (
    <div className="w-full space-y-6">
      {/* Navigation & Breadcrumb Context */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
          <Link
            href={fromMyChallenges ? "/my-problems" : "/problems"}
            className="inline-flex items-center gap-2 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {fromMyChallenges ? "Back to My Challenges" : "Back to Challenges"}
          </Link>
          {data && (fromMyChallenges || (user && user.id === data.submitter?.id)) && (
            <>
              <ChevronRight className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <Link href="/my-problems" className="text-xs text-indigo-300 hover:text-indigo-200">
                My Challenges
              </Link>
              <ChevronRight className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <span className="text-xs text-slate-400 truncate max-w-[260px]">{data.title}</span>
            </>
          )}
        </div>
      </div>

      <StateView loading={loading} error={error} data={data} onRetry={refetch} skeletonCount={1}>
        {(p) => {
          const isOwnerOrAdmin = Boolean(user && (user.role === "admin" || user.id === p.submitter?.id));
          const submittedDate = new Date(p.submittedAt ?? p.createdAt).toLocaleDateString();
          const updatedDate = p.updatedAt ? new Date(p.updatedAt).toLocaleDateString() : null;

          const rawS = (p.structured ?? {}) as Record<string, unknown>;
          const s: StructuredAnalysis =
            (rawS.ai_suggestion as StructuredAnalysis) ?? (rawS as StructuredAnalysis) ?? {};
          const finalValues = (rawS.final_values ?? {}) as Record<string, unknown>;
          const accepted = (rawS.suggestion_accepted ?? {}) as Record<string, boolean>;

          const centralProblem =
            (typeof s.central_societal_problem === "string" && s.central_societal_problem.trim()) ||
            (typeof s.central_problem === "string" && s.central_problem.trim()) ||
            (typeof s.summary === "string" && s.summary.trim()) ||
            null;
          const rootCauses = asStringList(s.root_causes ?? s.underlying_causes);
          const secondaryDomains = asStringList(s.secondary_domains);
          const researchAreas = asStringList(finalValues.research_areas ?? s.research_areas);
          const requiredExpertise = asStringList(
            finalValues.required_skills ?? s.required_expertise ?? s.skills_needed
          );
          const researchObjectives = asStringList(s.research_objectives);
          const desiredOutcome =
            (typeof finalValues.desired_outcome === "string" && finalValues.desired_outcome.trim()) ||
            (typeof s.desired_outcome === "string" && s.desired_outcome.trim()) ||
            null;
          const isConfirmedRequirements = Boolean(finalValues.required_skills || accepted.skills);

          const hasStructuredAnalysis = Boolean(
            centralProblem ||
              rootCauses.length > 0 ||
              secondaryDomains.length > 0 ||
              researchAreas.length > 0 ||
              requiredExpertise.length > 0 ||
              researchObjectives.length > 0 ||
              desiredOutcome
          );

          const originalSubmissionText =
            p.originalText && p.originalText.trim() && p.originalText.trim() !== p.description.trim()
              ? p.originalText
              : null;
          const confirmedText =
            p.userConfirmedText &&
            p.userConfirmedText.trim() &&
            p.userConfirmedText.trim() !== p.description.trim() &&
            p.userConfirmedText.trim() !== (originalSubmissionText ?? "").trim()
              ? p.userConfirmedText
              : null;

          return (
            <div className="space-y-6">
              {/* Challenge Overview + Compact Info Sidebar */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                {/* Main Challenge Overview */}
                <GlassCard className="lg:col-span-2 space-y-5 min-w-0">
                  {/* Top Area: Metadata Badges */}
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      label={`Urgency: ${p.urgency}`}
                      variant={p.urgency === "critical" ? "danger" : p.urgency === "high" ? "warning" : "neutral"}
                    />
                    <StatusBadge label={p.status.replace("_", " ")} variant="info" />
                    {p.visibility && (
                      <StatusBadge label={p.visibility.replace("_", " ")} variant="neutral" />
                    )}
                    {p.domain && (
                      <Link href={`/domains/${p.domain.slug}`}>
                        <StatusBadge label={`${p.domain.icon ?? ""} ${p.domain.name}`} variant="neutral" />
                      </Link>
                    )}
                    {p.subdomain && <StatusBadge label={p.subdomain} variant="neutral" />}
                  </div>

                  {/* Title & Submitter Area */}
                  <div className="space-y-2.5">
                    <h1 className="text-2xl sm:text-3xl font-bold text-white">{p.title}</h1>

                    <div className="flex flex-wrap items-center gap-4 text-sm text-slate-300">
                      {p.geography && (
                        <span className="inline-flex items-center gap-1.5">
                          <Globe2 className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                          {p.geography}
                        </span>
                      )}
                      {p.submitter && (
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                          Submitted by {p.submitter.fullName}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5 text-slate-400">
                        <Calendar className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                        Submitted {submittedDate}
                      </span>
                    </div>
                  </div>

                  {/* Submitted Description Area (Original User Content) */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Submitted Challenge Description
                      </h2>
                      <StatusBadge label="Original Submission" variant="neutral" />
                    </div>
                    <div className="prose prose-invert max-w-none text-slate-200 leading-relaxed whitespace-pre-line">
                      {originalSubmissionText ?? p.description}
                    </div>
                  </div>

                  {originalSubmissionText && (
                    <div className="pt-4 border-t border-slate-700/50 space-y-2">
                      <div className="flex items-center gap-2">
                        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Active Challenge Brief
                        </h2>
                        <StatusBadge label="User Confirmed" variant="info" />
                      </div>
                      <div className="prose prose-invert max-w-none text-slate-200 leading-relaxed whitespace-pre-line">
                        {p.description}
                      </div>
                    </div>
                  )}

                  {confirmedText && (
                    <div className="pt-4 border-t border-slate-700/50 space-y-2">
                      <div className="flex items-center gap-2">
                        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Confirmed Text
                        </h2>
                        <StatusBadge label="User Confirmed" variant="info" />
                      </div>
                      <div className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                        {confirmedText}
                      </div>
                    </div>
                  )}

                  {/* AI-Generated Structured Challenge Analysis (clearly separated) */}
                  {hasStructuredAnalysis && (
                    <div className="pt-4 border-t border-slate-700/50 space-y-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Sparkles className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                        <h2 className="text-sm font-semibold text-white">Structured Challenge Analysis</h2>
                        <StatusBadge
                          label={isConfirmedRequirements ? "User-Confirmed Requirements" : "AI-Generated Analysis (Review Pending)"}
                          variant={isConfirmedRequirements ? "success" : "info"}
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-200">
                        {centralProblem && (
                          <div className="md:col-span-2 p-3 rounded-xl bg-slate-900/50 border border-slate-700/50 space-y-1">
                            <div className="font-semibold text-indigo-300">Central Problem</div>
                            <p className="text-slate-200 leading-relaxed">{centralProblem}</p>
                          </div>
                        )}
                        {rootCauses.length > 0 && (
                          <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-700/50 space-y-1.5">
                            <div className="font-semibold text-indigo-300">Root Causes</div>
                            <ul className="list-disc list-inside space-y-1 text-slate-300">
                              {rootCauses.map((rc) => (
                                <li key={rc}>{rc}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {(researchObjectives.length > 0 || desiredOutcome) && (
                          <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-700/50 space-y-1.5">
                            <div className="font-semibold text-indigo-300">Research Objectives &amp; Outcome</div>
                            {desiredOutcome && <p className="text-slate-200">{desiredOutcome}</p>}
                            {researchObjectives.length > 0 && (
                              <ul className="list-disc list-inside space-y-1 text-slate-300">
                                {researchObjectives.map((obj) => (
                                  <li key={obj}>{obj}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                        {(researchAreas.length > 0 || secondaryDomains.length > 0) && (
                          <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-700/50 space-y-2">
                            <div className="font-semibold text-indigo-300">Research Areas &amp; Secondary Domains</div>
                            <div className="flex flex-wrap gap-1.5">
                              {secondaryDomains.map((d) => (
                                <StatusBadge key={d} label={d} variant="neutral" />
                              ))}
                              {researchAreas.map((ra) => (
                                <StatusBadge key={ra} label={ra} variant="info" />
                              ))}
                            </div>
                          </div>
                        )}
                        {requiredExpertise.length > 0 && (
                          <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-700/50 space-y-2">
                            <div className="flex items-center justify-between">
                              <div className="font-semibold text-indigo-300">Required Expertise &amp; Skills</div>
                              <StatusBadge
                                label={isConfirmedRequirements ? "Confirmed by Submitter" : "AI Suggested"}
                                variant={isConfirmedRequirements ? "success" : "neutral"}
                              />
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {requiredExpertise.map((ex) => (
                                <StatusBadge key={ex} label={ex} variant={isConfirmedRequirements ? "info" : "neutral"} />
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Supporting Information: Stakeholders & Aligned UN SDGs */}
                  {(p.stakeholders.length > 0 || p.sdgs.length > 0) && (
                    <div
                      className={`pt-4 border-t border-slate-700/50 grid grid-cols-1 ${
                        p.stakeholders.length > 0 && p.sdgs.length > 0 ? "lg:grid-cols-2" : ""
                      } gap-6`}
                    >
                      {p.stakeholders.length > 0 && (
                        <div>
                          <h2 className="text-sm font-semibold text-slate-200 mb-2">Key Stakeholders</h2>
                          <div className="flex flex-wrap gap-2">
                            {p.stakeholders.map((st) => (
                              <StatusBadge key={st} label={st} variant="neutral" />
                            ))}
                          </div>
                        </div>
                      )}

                      {p.sdgs.length > 0 && (
                        <div>
                          <h2 className="text-sm font-semibold text-slate-200 mb-2">Aligned UN SDGs</h2>
                          <div className="flex flex-wrap gap-2">
                            {p.sdgs.map((item) => (
                              <StatusBadge
                                key={item.sdg.number}
                                label={`SDG ${item.sdg.number}: ${item.sdg.name}`}
                                variant="success"
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </GlassCard>

                {/* Compact Challenge Information Sidebar */}
                <GlassCard className="lg:col-span-1 space-y-4 min-w-0">
                  <h2 className="text-sm font-semibold text-white">Challenge Summary</h2>
                  <dl className="space-y-3 text-xs">
                    <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800">
                      <dt className="text-slate-400">Status</dt>
                      <dd className="text-slate-100 font-medium capitalize">{p.status.replace("_", " ")}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800">
                      <dt className="text-slate-400">Urgency</dt>
                      <dd className="text-slate-100 font-medium capitalize">{p.urgency}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800">
                      <dt className="text-slate-400">Submitted</dt>
                      <dd className="text-slate-100">{submittedDate}</dd>
                    </div>
                    {updatedDate && (
                      <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800">
                        <dt className="text-slate-400">Last Updated</dt>
                        <dd className="text-slate-100">{updatedDate}</dd>
                      </div>
                    )}
                    {p.domain && (
                      <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800">
                        <dt className="text-slate-400">Primary Domain</dt>
                        <dd className="text-indigo-300 font-medium text-right">{p.domain.name}</dd>
                      </div>
                    )}
                    {p.subdomain && (
                      <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800">
                        <dt className="text-slate-400">Research Area</dt>
                        <dd className="text-slate-200 text-right">{p.subdomain}</dd>
                      </div>
                    )}
                    {p.geography && (
                      <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800">
                        <dt className="text-slate-400">Location</dt>
                        <dd className="text-slate-200 text-right">{p.geography}</dd>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800">
                      <dt className="text-slate-400">Stakeholders</dt>
                      <dd className="text-slate-200">{p.stakeholders.length}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-1.5">
                      <dt className="text-slate-400">Matched Collaborators</dt>
                      <dd className="text-emerald-300 font-semibold">{p.matches.length}</dd>
                    </div>
                  </dl>

                  {isOwnerOrAdmin && (
                    <div className="pt-2 space-y-2 border-t border-slate-800">
                      <a
                        href="#matched-collaborators"
                        className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        View Matched Collaborators
                      </a>
                      <a
                        href="#shortlist-section"
                        className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-violet-500/40 bg-violet-950/40 hover:bg-violet-900/50 text-violet-200 text-xs font-medium transition-colors"
                      >
                        <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        Shortlist &amp; Evaluation
                      </a>
                      <Link
                        href="/privacy"
                        className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-slate-700 bg-slate-900/70 hover:bg-slate-800 text-slate-200 text-xs font-medium transition-colors"
                      >
                        <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                        Manage Privacy &amp; Sharing
                      </Link>
                    </div>
                  )}

                  {!isOwnerOrAdmin && user && (
                    <div className="pt-2 space-y-2 border-t border-slate-800">
                      <CollaborationRequestButton problemId={p.id} problemTitle={p.title} />
                    </div>
                  )}
                </GlassCard>
              </div>

              {AI_ENABLED && user && (
                <div className="space-y-6">
                  {isOwnerOrAdmin && (
                    <>
                      <section id="matched-collaborators" aria-label="Matched Collaborators">
                        <MatchesTabPanel key={p.id} problemId={p.id} />
                      </section>

                      <section id="shortlist-section" aria-label="Shortlisted Candidates and Evaluation">
                        <ShortlistTabPanel key={`shortlist-${p.id}`} problemId={p.id} currentUserId={user.id} />
                      </section>

                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                        <div className="min-w-0">
                          <TeamBuilderPanel key={p.id} problemId={p.id} />
                        </div>
                        <div className="min-w-0">
                          <MatchAssistantPanel key={p.id} problemId={p.id} />
                        </div>
                      </div>

                      <FindCollaboratorsPanel key={p.id} problemId={p.id} layoutVariant="grid" />
                    </>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                    <div className="min-w-0">
                      <RelatedChallengesPanel
                        key={p.id}
                        mode="detail"
                        sourceProblemId={p.id}
                        title={p.title}
                        description={p.description}
                        domain={p.domain?.name}
                        geography={p.geography || undefined}
                        stakeholders={p.stakeholders}
                      />
                    </div>
                    <div className="min-w-0">
                      <HowNexusReadsPanel key={p.id} text={`${p.title}\n\n${p.description}`} />
                    </div>
                  </div>

                  {(user.role === "citizen" || user.role === "admin") && (
                    <ProblemBreakdownCard
                      key={p.id}
                      text={`${p.title}\n\n${p.description}`}
                      title={p.title}
                      domainSlug={p.domain?.slug}
                    />
                  )}
                </div>
              )}
            </div>
          );
        }}
      </StateView>
    </div>
  );
}
