"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import { Search, Globe2, PlusCircle } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { useI18n } from "@/components/i18n/I18nProvider";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";
import { TranslationToggle } from "@/components/i18n/TranslationToggle";
import { localiseDomain } from "@/lib/i18n/domain-labels";
import type { MessageKey } from "@/lib/i18n";

import { FALLBACK_CHALLENGE_IMAGE_PATH } from "@/lib/challenges/image-library";

type Problem = {
  id: string;
  title: string;
  description: string;
  subdomain?: string | null;
  geography?: string | null;
  urgency: string;
  status: string;
  stakeholders?: string[];
  domain?: { slug: string; name: string; icon?: string | null } | null;
  sdgs: Array<{ sdg: { number: number; name: string } }>;
  _count?: { matches: number; teams: number };
  coverImage?: {
    assetId: string;
    url: string;
    alt: string;
    title: string;
    selectionMethod: string;
    isFallback: boolean;
  } | null;
};

type Domain = { slug: string; name: string };

export default function ProblemsPage() {
  const { t, locale } = useI18n();
  const [search, setSearch] = useState("");
  const [domain, setDomain] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [urgency, setUrgency] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<"newest" | "updated" | "urgency">("newest");
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [prevCursors, setPrevCursors] = useState<(string | undefined)[]>([]);
  const [detectedLangChip, setDetectedLangChip] = useState<string | null>(null);
  const detectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const queryParams = new URLSearchParams({ limit: "12" });
  if (search.trim()) queryParams.set("text", search.trim());
  if (domain) queryParams.set("domain", domain);
  if (subdomain.trim()) queryParams.set("subdomain", subdomain.trim());
  if (urgency) queryParams.set("urgency", urgency);
  if (status) queryParams.set("status", status);
  if (sort !== "newest") queryParams.set("sort", sort);
  if (cursor) queryParams.set("cursor", cursor);

  const domains = useApiQuery<Domain[]>("/domains?limit=50");
  const problems = useApiQuery<Problem[]>(`/problems?${queryParams.toString()}`);

  const isIndic = locale === "hi" || locale === "pa";
  const indicLocale = locale as "hi" | "pa";

  const handleSearch = (val: string) => {
    setSearch(val);
    setCursor(undefined);
    setPrevCursors([]);
    if (detectTimer.current) clearTimeout(detectTimer.current);
    if (!val.trim()) { setDetectedLangChip(null); return; }
    detectTimer.current = setTimeout(async () => {
      try {
        const res = await fetch("/api/v1/lang/detect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: val }),
        });
        if (res.ok) {
          const d = await res.json();
          const detected = d.data?.primary ?? d.primary ?? d.language;
          if (detected && detected !== "en") {
            const names: Record<string, string> = { hi: "हिन्दी", pa: "ਪੰਜਾਬੀ", ur: "اردو" };
            setDetectedLangChip(names[detected] ?? detected);
          } else {
            setDetectedLangChip(null);
          }
        }
      } catch { /* silent */ }
    }, 500);
  };

  const resetFilters = () => {
    setSearch(""); setDomain(""); setSubdomain(""); setUrgency(""); setStatus(""); setSort("newest");
    setCursor(undefined); setPrevCursors([]); setDetectedLangChip(null);
  };

  const localiseUrgency = (u: string): string => {
    const keyMap: Record<string, MessageKey> = {
      critical: "problems.urgency.critical",
      high: "problems.urgency.high",
      medium: "problems.urgency.medium",
      low: "problems.urgency.low",
    };
    return keyMap[u] ? t(keyMap[u]) : u;
  };

  const localiseStatus = (s: string): string => {
    const keyMap: Record<string, MessageKey> = {
      submitted: "problems.status.submitted",
      under_review: "problems.status.under_review",
      matched: "problems.status.matched",
      in_progress: "problems.status.in_progress",
      resolved: "problems.status.resolved",
    };
    return keyMap[s] ? t(keyMap[s]) : s.replace("_", " ");
  };

  const localDomainName = (slug: string, fallback: string): string =>
    localiseDomain(slug, fallback, t);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white">{t("problems.heading")}</h1>
          <p className="text-slate-300 mt-1">{t("problems.subheading")}</p>
          {isIndic && (
            <span className="inline-block mt-2 text-xs text-amber-300 bg-amber-900/40 border border-amber-500/30 rounded-full px-2.5 py-0.5">
              {t("lang.experimentalBadge")}
            </span>
          )}
        </div>
        <Link
          href="/problems/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors self-start"
        >
          <PlusCircle className="w-4 h-4" aria-hidden="true" />
          {t("problems.submitChallenge")}
        </Link>
      </div>

      {/* Filters */}
      <GlassCard className="p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <label htmlFor="problem-search" className="sr-only">
              {t("problems.heading")}
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" aria-hidden="true" />
            <input
              id="problem-search"
              type="search"
              value={search}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder={t("problems.searchPlaceholder")}
              className="glass-input w-full pl-10 pr-3 py-2 rounded-xl text-sm"
            />
            {detectedLangChip && (
              <span className="absolute right-3 top-2 text-xs bg-indigo-600/80 text-white rounded-full px-2 py-0.5">
                {t("search.searchingIn", { lang: detectedLangChip })}
              </span>
            )}
          </div>

          <div>
            <label htmlFor="filter-domain" className="sr-only">{t("problems.allDomains")}</label>
            <select
              id="filter-domain"
              value={domain}
              onChange={(e) => { setDomain(e.target.value); setCursor(undefined); setPrevCursors([]); }}
              className="glass-input w-full px-3 py-2 rounded-xl text-sm"
            >
              <option value="">{t("problems.allDomains")}</option>
              {domains.data?.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {localDomainName(d.slug, d.name)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-urgency" className="sr-only">{t("problems.allUrgencies")}</label>
            <select
              id="filter-urgency"
              value={urgency}
              onChange={(e) => { setUrgency(e.target.value); setCursor(undefined); setPrevCursors([]); }}
              className="glass-input w-full px-3 py-2 rounded-xl text-sm"
            >
              <option value="">{t("problems.allUrgencies")}</option>
              <option value="critical">{t("problems.urgency.critical")}</option>
              <option value="high">{t("problems.urgency.high")}</option>
              <option value="medium">{t("problems.urgency.medium")}</option>
              <option value="low">{t("problems.urgency.low")}</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-status" className="sr-only">{t("problems.allStatuses")}</label>
            <select
              id="filter-status"
              value={status}
              onChange={(e) => { setStatus(e.target.value); setCursor(undefined); setPrevCursors([]); }}
              className="glass-input w-full px-3 py-2 rounded-xl text-sm"
            >
              <option value="">{t("problems.allStatuses")}</option>
              <option value="submitted">{t("problems.status.submitted")}</option>
              <option value="under_review">{t("problems.status.under_review")}</option>
              <option value="matched">{t("problems.status.matched")}</option>
              <option value="in_progress">{t("problems.status.in_progress")}</option>
              <option value="resolved">{t("problems.status.resolved")}</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-3 pt-3 border-t border-slate-800/70">
          <div className="lg:col-span-2">
            <label htmlFor="filter-subdomain" className="sr-only">Filter by research area or subdomain</label>
            <input
              id="filter-subdomain"
              type="text"
              value={subdomain}
              onChange={(e) => { setSubdomain(e.target.value); setCursor(undefined); setPrevCursors([]); }}
              placeholder="Filter by research area / subdomain..."
              className="glass-input w-full px-3 py-2 rounded-xl text-xs"
            />
          </div>
          <div>
            <label htmlFor="sort-problems" className="sr-only">Sort challenges</label>
            <select
              id="sort-problems"
              value={sort}
              onChange={(e) => { setSort(e.target.value as "newest" | "updated" | "urgency"); setCursor(undefined); setPrevCursors([]); }}
              className="glass-input w-full px-3 py-2 rounded-xl text-xs"
            >
              <option value="newest">Sort: Recently Submitted</option>
              <option value="updated">Sort: Last Updated</option>
              <option value="urgency">Sort: Urgency</option>
            </select>
          </div>
        </div>
      </GlassCard>

      <StateView
        loading={problems.loading}
        error={problems.error}
        data={problems.data}
        isEmpty={problems.data?.length === 0}
        onRetry={problems.refetch}
        emptyAction={
          <button
            type="button"
            onClick={resetFilters}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium"
          >
            {t("common.retry")}
          </button>
        }
      >
        {(items) => (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {items.map((p, idx) => {
                const imgSrc = p.coverImage?.url || FALLBACK_CHALLENGE_IMAGE_PATH;
                const imgAlt = p.coverImage?.alt || `${p.title} — Societal challenge illustration`;
                return (
                <Link key={p.id} href={`/problems/${p.id}`} className="group block h-full">
                  <GlassCard className="!p-0 overflow-hidden h-full flex flex-col hover:border-indigo-400/50 transition-colors">
                    <div className="relative aspect-video w-full overflow-hidden bg-slate-900/90 border-b border-slate-700/50 shrink-0">
                      <img
                        src={imgSrc}
                        alt={imgAlt}
                        width={800}
                        height={450}
                        loading={idx < 3 ? "eager" : "lazy"}
                        decoding="async"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (!target.dataset.fallbackApplied) {
                            target.dataset.fallbackApplied = "1";
                            target.src = FALLBACK_CHALLENGE_IMAGE_PATH;
                          }
                        }}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <StatusBadge
                            label={localiseUrgency(p.urgency)}
                            variant={p.urgency === "critical" ? "danger" : p.urgency === "high" ? "warning" : "neutral"}
                          />
                          <StatusBadge label={localiseStatus(p.status)} variant="info" />
                        </div>
                        <h2 className="text-lg font-semibold text-white group-hover:text-indigo-300 transition-colors mb-2 line-clamp-2">
                          {p.title}
                        </h2>
                        <div className="mb-3">
                          <p className="text-sm text-slate-300 line-clamp-3">{p.description}</p>
                          {isIndic && (
                            <TranslationToggle
                              originalText={p.description}
                              targetLocale={indicLocale}
                              variant="compact"
                              className="mt-1"
                            />
                          )}
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-700/50 space-y-2">
                        {p.domain && (
                          <div className="text-xs text-indigo-300 font-medium">
                            {p.domain.icon} {localDomainName(p.domain.slug, p.domain.name)}
                            {p.subdomain ? <span className="text-slate-400 font-normal"> · {p.subdomain}</span> : null}
                          </div>
                        )}
                        {p.sdgs && p.sdgs.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {p.sdgs.slice(0, 2).map((item) => (
                              <StatusBadge
                                key={item.sdg.number}
                                label={`SDG ${item.sdg.number}`}
                                variant="success"
                              />
                            ))}
                            {p.sdgs.length > 2 && (
                              <StatusBadge label={`+${p.sdgs.length - 2} SDGs`} variant="neutral" />
                            )}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                          {p.geography ? (
                            <span className="inline-flex items-center gap-1.5">
                              <Globe2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{p.geography}</span>
                            </span>
                          ) : (
                            <span />
                          )}
                          {p._count && p._count.matches > 0 && (
                            <span className="text-[11px] text-indigo-300/90">
                              {p._count.matches} {p._count.matches === 1 ? "match" : "matches"}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </GlassCard>
                </Link>
                );
              })}
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between pt-4">
              <p className="text-sm text-slate-400">
                {problems.pagination?.total !== undefined
                  ? `${problems.pagination.total} ${t("problems.heading").toLowerCase()}`
                  : ""}
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={prevCursors.length === 0}
                  onClick={() => {
                    const copy = [...prevCursors];
                    const last = copy.pop();
                    setPrevCursors(copy);
                    setCursor(last);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-600 text-sm text-slate-200 disabled:opacity-40 hover:bg-slate-800/60"
                >
                  {t("common.previous")}
                </button>
                <button
                  type="button"
                  disabled={!problems.pagination?.hasMore || !problems.pagination?.nextCursor}
                  onClick={() => {
                    setPrevCursors((prev) => [...prev, cursor]);
                    setCursor(problems.pagination?.nextCursor);
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-sm text-white disabled:opacity-40 hover:bg-indigo-500"
                >
                  {t("common.loadMore")}
                </button>
              </div>
            </div>
          </>
        )}
      </StateView>
    </div>
  );
}
