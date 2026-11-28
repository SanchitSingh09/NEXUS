"use client";

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Building2, Clock, Globe2, BookOpen, Briefcase } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { useI18n } from "@/components/i18n/I18nProvider";
import { TranslationToggle } from "@/components/i18n/TranslationToggle";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

type ResearcherDetail = {
  id: string;
  title?: string | null;
  department?: string | null;
  bio?: string | null;
  researchAreas: string[];
  hIndex?: number | null;
  availability: string;
  weeklyHoursCapacity: number;
  languages: string[];
  orcid?: string | null;
  user: { id: string; fullName: string };
  institution?: { name: string; city: string; country: string; website?: string | null } | null;
  skills: Array<{ id: string; name: string; category: string; level: number }>;
  publications: Array<{ id: string; title: string; abstract: string; year: number; venue?: string | null; doi?: string | null }>;
  projects: Array<{ id: string; title: string; summary: string; outcome?: string | null; year: number; status: string }>;
};

export default function ResearcherDetailPage() {
  const { t, locale } = useI18n();
  const params = useParams<{ id: string }>();
  const { data, loading, error, refetch } = useApiQuery<ResearcherDetail>(`/researchers/${params.id}`);
  const isIndic = locale === "hi" || locale === "pa";
  const indicLocale = locale as "hi" | "pa";

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <Link href="/researchers" className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white">
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        {t("detail.backToResearchers")}
      </Link>

      <StateView loading={loading} error={error} data={data} onRetry={refetch} skeletonCount={1}>
        {(r) => (
          <div className="space-y-6">
            <GlassCard className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-white">{r.user.fullName}</h1>
                  <p className="text-indigo-300 text-sm mt-1">
                    {r.title} {r.department ? `• ${r.department}` : ""}
                  </p>
                </div>
                <StatusBadge
                  label={t("detail.availability", { value: r.availability })}
                  variant={r.availability === "open" ? "success" : r.availability === "limited" ? "warning" : "neutral"}
                />
              </div>

              <div className="flex flex-wrap gap-5 text-sm text-slate-300">
                {r.institution && (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                    {r.institution.name} ({r.institution.city}, {r.institution.country})
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                  {t("detail.hrsPerWeek", { hours: String(r.weeklyHoursCapacity) })}
                </span>
                {r.languages.length > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Globe2 className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                    {r.languages.join(", ")}
                  </span>
                )}
              </div>

              {r.bio && (
                <div>
                  <p className="text-slate-200 leading-relaxed">{r.bio}</p>
                  {isIndic && (
                    <TranslationToggle originalText={r.bio} targetLocale={indicLocale} className="mt-2" />
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-slate-700/50 space-y-2">
                <h2 className="text-sm font-semibold text-slate-200">{t("detail.skillsAndProficiency")}</h2>
                <div className="flex flex-wrap gap-2">
                  {r.skills.map((s) => (
                    <StatusBadge key={s.id} label={`${s.name} (L${s.level})`} variant="info" />
                  ))}
                </div>
              </div>
            </GlassCard>

            <GlassCard className="space-y-4">
              <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-indigo-300" aria-hidden="true" />
                {t("detail.publications", { count: String(r.publications.length) })}
              </h2>
              <div className="space-y-4">
                {r.publications.map((pub) => (
                  <div key={pub.id} className="p-4 rounded-xl bg-slate-900/50 border border-slate-700/40 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold text-white text-base">{pub.title}</h3>
                      <span className="text-xs font-mono text-indigo-300 shrink-0">{pub.year}</span>
                    </div>
                    {pub.venue && <p className="text-xs text-slate-400">{pub.venue} {pub.doi ? `• DOI: ${pub.doi}` : ""}</p>}
                    <p className="text-sm text-slate-300 leading-relaxed">{pub.abstract}</p>
                    {isIndic && (
                      <TranslationToggle originalText={pub.abstract} targetLocale={indicLocale} variant="compact" />
                    )}
                  </div>
                ))}
              </div>
            </GlassCard>

            {r.projects.length > 0 && (
              <GlassCard className="space-y-4">
                <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                  <Briefcase className="w-5 h-5 text-indigo-300" aria-hidden="true" />
                  {t("detail.projects", { count: String(r.projects.length) })}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {r.projects.map((proj) => (
                    <div key={proj.id} className="p-4 rounded-xl bg-slate-900/50 border border-slate-700/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono text-slate-400">{proj.year}</span>
                        <StatusBadge label={proj.status} variant={proj.status === "completed" ? "success" : "info"} />
                      </div>
                      <h3 className="font-semibold text-white">{proj.title}</h3>
                      <p className="text-sm text-slate-300">{proj.summary}</p>
                      {proj.outcome && (
                        <p className="text-xs text-emerald-300">{t("detail.outcome", { value: proj.outcome })}</p>
                      )}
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
