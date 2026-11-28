"use client";

import Link from "next/link";
import { useApiQuery } from "@/hooks/useApi";
import { useI18n } from "@/components/i18n/I18nProvider";
import { localiseDomain } from "@/lib/i18n/domain-labels";
import { TranslationToggle } from "@/components/i18n/TranslationToggle";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

type Domain = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  _count?: { problems: number };
};

export default function DomainsPage() {
  const { t, locale } = useI18n();
  const { data, loading, error, refetch } = useApiQuery<Domain[]>("/domains?limit=50");
  const isIndic = locale === "hi" || locale === "pa";
  const indicLocale = locale as "hi" | "pa";

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">{t("domains.heading")}</h1>
        <p className="text-slate-300 mt-2">{t("domains.subheading")}</p>
        {isIndic && (
          <span className="inline-block mt-2 text-xs text-amber-300 bg-amber-900/40 border border-amber-500/30 rounded-full px-2.5 py-0.5">
            {t("lang.experimentalBadge")}
          </span>
        )}
      </div>

      <StateView
        loading={loading}
        error={error}
        data={data}
        isEmpty={data?.length === 0}
        onRetry={refetch}
      >
        {(domains) => (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {domains.map((domain) => (
              <Link key={domain.id} href={`/domains/${domain.slug}`} className="group block">
                <GlassCard className="h-full hover:border-indigo-400/50 transition-colors">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <span className="text-3xl" aria-hidden="true">
                      {domain.icon || "🌐"}
                    </span>
                    <StatusBadge
                      label={t("domains.problemCount", { count: String(domain._count?.problems ?? 0) })}
                      variant="info"
                    />
                  </div>
                  <h2 className="text-xl font-semibold text-white group-hover:text-indigo-300 transition-colors mb-2">
                    {localiseDomain(domain.slug, domain.name, t)}
                  </h2>
                  {domain.description && (
                    <div>
                      <p className="text-sm text-slate-300">{domain.description}</p>
                      {isIndic && (
                        <TranslationToggle
                          originalText={domain.description}
                          targetLocale={indicLocale}
                          variant="compact"
                          className="mt-1.5"
                        />
                      )}
                    </div>
                  )}
                </GlassCard>
              </Link>
            ))}
          </div>
        )}
      </StateView>
    </div>
  );
}
