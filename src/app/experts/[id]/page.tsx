"use client";

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Building2, Clock, Globe2, Briefcase } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { useI18n } from "@/components/i18n/I18nProvider";
import { TranslationToggle } from "@/components/i18n/TranslationToggle";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

type ExpertDetail = {
  id: string;
  jobTitle?: string | null;
  yearsExperience?: number | null;
  bio?: string | null;
  industrySector?: string | null;
  availability: string;
  weeklyHoursCapacity: number;
  engagementTypes: string[];
  languages: string[];
  user: { id: string; fullName: string };
  institution?: { name: string; city: string; country: string } | null;
  skills: Array<{ id: string; name: string; category: string; level: number }>;
  projects: Array<{ id: string; title: string; summary: string; outcome?: string | null; year: number; status: string }>;
};

export default function ExpertDetailPage() {
  const { t, locale } = useI18n();
  const params = useParams<{ id: string }>();
  const { data, loading, error, refetch } = useApiQuery<ExpertDetail>(`/experts/${params.id}`);
  const isIndic = locale === "hi" || locale === "pa";
  const indicLocale = locale as "hi" | "pa";

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <Link href="/experts" className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white">
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        {t("detail.backToExperts")}
      </Link>

      <StateView loading={loading} error={error} data={data} onRetry={refetch} skeletonCount={1}>
        {(e) => (
          <div className="space-y-6">
            <GlassCard className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-white">{e.user.fullName}</h1>
                  <p className="text-indigo-300 text-sm mt-1">
                    {e.jobTitle} {e.industrySector ? `• ${e.industrySector}` : ""}
                  </p>
                </div>
                <StatusBadge
                  label={t("detail.availability", { value: e.availability })}
                  variant={e.availability === "open" ? "success" : e.availability === "limited" ? "warning" : "neutral"}
                />
              </div>

              <div className="flex flex-wrap gap-5 text-sm text-slate-300">
                {e.institution && (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                    {e.institution.name} ({e.institution.city}, {e.institution.country})
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                  {t("detail.hrsPerWeek", { hours: String(e.weeklyHoursCapacity) })}
                </span>
                {e.languages.length > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Globe2 className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                    {e.languages.join(", ")}
                  </span>
                )}
              </div>

              {e.bio && (
                <div>
                  <p className="text-slate-200 leading-relaxed">{e.bio}</p>
                  {isIndic && (
                    <TranslationToggle originalText={e.bio} targetLocale={indicLocale} className="mt-2" />
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-700/50">
                <div>
                  <h2 className="text-sm font-semibold text-slate-200 mb-2">{t("common.skills")}</h2>
                  <div className="flex flex-wrap gap-2">
                    {e.skills.map((s) => (
                      <StatusBadge key={s.id} label={`${s.name} (L${s.level})`} variant="info" />
                    ))}
                  </div>
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-200 mb-2">{t("detail.engagementTypes")}</h2>
                  <div className="flex flex-wrap gap-2">
                    {e.engagementTypes.map((et) => (
                      <StatusBadge key={et} label={et.replace("_", " ")} variant="success" />
                    ))}
                  </div>
                </div>
              </div>
            </GlassCard>

            {e.projects.length > 0 && (
              <GlassCard className="space-y-4">
                <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                  <Briefcase className="w-5 h-5 text-indigo-300" aria-hidden="true" />
                  {t("detail.fieldDeployments", { count: String(e.projects.length) })}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {e.projects.map((proj) => (
                    <div key={proj.id} className="p-4 rounded-xl bg-slate-900/50 border border-slate-700/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono text-slate-400">{proj.year}</span>
                        <StatusBadge label={proj.status} variant={proj.status === "completed" ? "success" : "info"} />
                      </div>
                      <h3 className="font-semibold text-white">{proj.title}</h3>
                      <p className="text-sm text-slate-300">{proj.summary}</p>
                      {proj.outcome && <p className="text-xs text-emerald-300">{t("detail.outcome", { value: proj.outcome })}</p>}
                    </div>
                  ))}
                </div>
              </GlassCard>
            )}
          </div>
        )}
      </StateView>
    </div>
  );
}
