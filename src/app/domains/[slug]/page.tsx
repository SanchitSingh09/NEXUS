"use client";

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Globe2 } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { useI18n } from "@/components/i18n/I18nProvider";
import { localiseDomain, localiseDomainDescription, localiseUrgency } from "@/lib/i18n/domain-labels";
import { TranslationToggle } from "@/components/i18n/TranslationToggle";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

type DomainDetail = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  _count?: { problems: number };
};

type Problem = {
  id: string;
  title: string;
  description: string;
  geography?: string | null;
  urgency: string;
  status: string;
};

export default function DomainDetailPage() {
  const { t, locale } = useI18n();
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const isIndic = locale === "hi" || locale === "pa";
  const indicLocale = locale as "hi" | "pa";

  const domain = useApiQuery<DomainDetail>(`/domains/${slug}`);
  const problems = useApiQuery<Problem[]>(`/problems?domain=${encodeURIComponent(slug)}&limit=24`);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <Link
        href="/domains"
        className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        {t("detail.backToDomains")}
      </Link>

      <StateView
        loading={domain.loading}
        error={domain.error}
        data={domain.data}
        onRetry={domain.refetch}
        skeletonCount={1}
      >
        {(d) => (
          <GlassCard className="space-y-3">
            <div className="flex items-center gap-4">
              <span className="text-4xl" aria-hidden="true">{d.icon || "🌐"}</span>
              <div>
                <h1 className="text-3xl font-bold text-white">{localiseDomain(d.slug, d.name, t)}</h1>
                <p className="text-sm text-indigo-300">
                  {t("detail.activeChallenges", { count: String(d._count?.problems ?? 0) })}
                </p>
              </div>
            </div>
            {d.description && (
              <p className="text-slate-200 text-base max-w-3xl">
                {localiseDomainDescription(d.slug, d.description, t)}
              </p>
            )}
          </GlassCard>
        )}
      </StateView>

      <section className="space-y-4">
        <h2 className="text-2xl font-bold text-white">{t("detail.challengesInDomain")}</h2>
        <StateView
          loading={problems.loading}
          error={problems.error}
          data={problems.data}
          isEmpty={problems.data?.length === 0}
          onRetry={problems.refetch}
          emptyTitle={t("detail.noChallengesYet")}
          emptyDescription={t("detail.noChallengesDesc")}
          emptyAction={
            <Link href="/problems/new" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">
              {t("problems.submitChallenge")}
            </Link>
          }
        >
          {(items) => (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {items.map((p) => (
                <Link key={p.id} href={`/problems/${p.id}`} className="group block">
                  <GlassCard className="h-full flex flex-col justify-between hover:border-indigo-400/50 transition-colors">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <StatusBadge
                          label={localiseUrgency(p.urgency, t)}
                          variant={p.urgency === "critical" ? "danger" : p.urgency === "high" ? "warning" : "neutral"}
                        />
                        <StatusBadge label={p.status.replace("_", " ")} variant="info" />
                      </div>
                      <h3 className="text-lg font-semibold text-white group-hover:text-indigo-300 transition-colors mb-2">
                        {p.title}
                      </h3>
                      <p className="text-sm text-slate-300 line-clamp-3">{p.description}</p>
                      {isIndic && (
                        <TranslationToggle
                          originalText={p.description}
                          targetLocale={indicLocale}
                          variant="compact"
                          className="mt-1.5"
                        />
                      )}
                    </div>
                    {p.geography && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-4 pt-3 border-t border-slate-700/50">
                        <Globe2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{p.geography}</span>
                      </div>
                    )}
                  </GlassCard>
                </Link>
              ))}
            </div>
          )}
        </StateView>
      </section>
    </div>
  );
}
