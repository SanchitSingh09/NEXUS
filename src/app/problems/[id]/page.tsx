"use client";

import React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Globe2, Users } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { useAuth } from "@/components/auth/AuthProvider";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";
import { RelatedChallengesPanel } from "@/components/submissions/RelatedChallengesPanel";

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
const AI_ENABLED = process.env.NEXT_PUBLIC_AI_FEATURES_ENABLED !== "false";

type ProblemDetail = {
  id: string;
  title: string;
  description: string;
  subdomain?: string | null;
  geography?: string | null;
  urgency: string;
  status: string;
  stakeholders: string[];
  createdAt: string;
  domain?: { slug: string; name: string; icon?: string | null } | null;
  submitter?: { id: string; fullName: string; role: string } | null;
  sdgs: Array<{ sdg: { number: number; name: string } }>;
  matches: Array<{ id: string; profileId: string; profileType: string; score: number; status: string }>;
};

export default function ProblemDetailPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const { data, loading, error, refetch } = useApiQuery<ProblemDetail>(`/problems/${params.id}`);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <Link
        href="/problems"
        className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Back to Challenges
      </Link>

      <StateView loading={loading} error={error} data={data} onRetry={refetch} skeletonCount={1}>
        {(p) => (
          <div className="space-y-6">
            <GlassCard className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  label={`Urgency: ${p.urgency}`}
                  variant={p.urgency === "critical" ? "danger" : p.urgency === "high" ? "warning" : "neutral"}
                />
                <StatusBadge label={p.status.replace("_", " ")} variant="info" />
                {p.domain && (
                  <Link href={`/domains/${p.domain.slug}`}>
                    <StatusBadge label={`${p.domain.icon ?? ""} ${p.domain.name}`} variant="neutral" />
                  </Link>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-white">{p.title}</h1>

              <div className="flex flex-wrap gap-4 text-sm text-slate-300">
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
              </div>

              <div className="prose prose-invert max-w-none text-slate-200 leading-relaxed whitespace-pre-line">
                {p.description}
              </div>

              {p.stakeholders.length > 0 && (
                <div className="pt-4 border-t border-slate-700/50">
                  <h2 className="text-sm font-semibold text-slate-200 mb-2">Key Stakeholders</h2>
                  <div className="flex flex-wrap gap-2">
                    {p.stakeholders.map((s) => (
                      <StatusBadge key={s} label={s} variant="neutral" />
                    ))}
                  </div>
                </div>
              )}

              {p.sdgs.length > 0 && (
                <div className="pt-4 border-t border-slate-700/50">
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
            </GlassCard>

            {AI_ENABLED && user && (
              <>
                {(user.role === "admin" || user.id === p.submitter?.id) && (
                  <>
                    <MatchesTabPanel problemId={p.id} />
                    <TeamBuilderPanel problemId={p.id} />
                    <MatchAssistantPanel problemId={p.id} />
                    <FindCollaboratorsPanel problemId={p.id} />
                  </>
                )}
                <RelatedChallengesPanel
                  mode="detail"
                  sourceProblemId={p.id}
                  title={p.title}
                  description={p.description}
                  domain={p.domain?.name}
                  geography={p.geography || undefined}
                  stakeholders={p.stakeholders}
                />
                <HowNexusReadsPanel text={`${p.title}\n\n${p.description}`} />
                {(user.role === "citizen" || user.role === "admin") && (
                  <ProblemBreakdownCard
                    text={`${p.title}\n\n${p.description}`}
                    title={p.title}
                    domainSlug={p.domain?.slug}
                  />
                )}
              </>
            )}
          </div>
        )}
      </StateView>
    </div>
  );
}
