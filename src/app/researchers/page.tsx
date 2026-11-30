"use client";

import React, { useState, useRef } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Search, Building2, BookOpen } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { useAuth } from "@/components/auth/AuthProvider";
import { useI18n } from "@/components/i18n/I18nProvider";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";
import { TranslationToggle } from "@/components/i18n/TranslationToggle";

const FindCollaboratorsPanel = dynamic(
  () => import("@/components/search/FindCollaboratorsPanel").then((m) => m.FindCollaboratorsPanel),
  { ssr: false }
);

type ResearcherItem = {
  id: string;
  title?: string | null;
  department?: string | null;
  bio?: string | null;
  hIndex?: number | null;
  availability: string;
  researchAreas: string[];
  user: { id: string; fullName: string };
  institution?: { name: string; country: string } | null;
  skills: Array<{ id: string; name: string; level: number }>;
  _count?: { publications: number };
  provenanceTier?: "demonstration_seed" | "verified_external" | "user_submitted";
};

export default function ResearchersPage() {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const [search, setSearch] = useState("");
  const [availability, setAvailability] = useState("");
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [prevCursors, setPrevCursors] = useState<(string | undefined)[]>([]);
  const [detectedLangChip, setDetectedLangChip] = useState<string | null>(null);
  const detectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const params = new URLSearchParams({ limit: "12" });
  if (search.trim()) params.set("search", search.trim());
  if (availability) params.set("availability", availability);
  if (cursor) params.set("cursor", cursor);

  const { data, pagination, loading, error, refetch } = useApiQuery<ResearcherItem[]>(
    `/researchers?${params.toString()}`
  );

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

  const isIndic = locale === "hi" || locale === "pa";
  const indicLocale = locale as "hi" | "pa";

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">{t("researchers.heading")}</h1>
        <p className="text-slate-300 mt-1">{t("researchers.subheading")}</p>
        {isIndic && (
          <span className="inline-block mt-2 text-xs text-amber-300 bg-amber-900/40 border border-amber-500/30 rounded-full px-2.5 py-0.5">
            {t("lang.experimentalBadge")}
          </span>
        )}
      </div>

      {user && <FindCollaboratorsPanel defaultProfileType="researcher" />}

      <GlassCard className="p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 relative">
            <label htmlFor="researcher-search" className="sr-only">{t("researchers.heading")}</label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" aria-hidden="true" />
            <input
              id="researcher-search"
              type="search"
              value={search}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder={t("researchers.searchPlaceholder")}
              className="glass-input w-full pl-10 pr-3 py-2 rounded-xl text-sm"
            />
            {detectedLangChip && (
              <span className="absolute right-3 top-2 text-xs bg-indigo-600/80 text-white rounded-full px-2 py-0.5">
                {t("search.searchingIn", { lang: detectedLangChip })}
              </span>
            )}
          </div>
          <div>
            <label htmlFor="researcher-availability" className="sr-only">{t("researchers.filterAvailability")}</label>
            <select
              id="researcher-availability"
              value={availability}
              onChange={(e) => { setAvailability(e.target.value); setCursor(undefined); setPrevCursors([]); }}
              className="glass-input w-full px-3 py-2 rounded-xl text-sm"
            >
              <option value="">{t("researchers.filterAvailability")}</option>
              <option value="open">{t("researchers.avail.open")}</option>
              <option value="limited">{t("researchers.avail.limited")}</option>
              <option value="closed">{t("researchers.avail.closed")}</option>
            </select>
          </div>
        </div>
      </GlassCard>

      <StateView
        loading={loading}
        error={error}
        data={data}
        isEmpty={data?.length === 0}
        onRetry={refetch}
      >
        {(items) => (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {items.map((r) => (
                <div key={r.id} className="group">
                  <GlassCard className="h-full flex flex-col justify-between hover:border-indigo-400/50 transition-colors">
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <StatusBadge
                            label={
                              r.availability === "open" ? t("researchers.avail.open")
                              : r.availability === "limited" ? t("researchers.avail.limited")
                              : t("researchers.avail.closed")
                            }
                            variant={r.availability === "open" ? "success" : r.availability === "limited" ? "warning" : "neutral"}
                          />
                          {r.provenanceTier === "demonstration_seed" && (
                            <StatusBadge label="Demonstration Seed" variant="neutral" />
                          )}
                          {r.provenanceTier === "verified_external" && (
                            <StatusBadge label="Verified Profile" variant="success" />
                          )}
                        </div>
                        {r.hIndex !== null && r.hIndex !== undefined && (
                          <span className="text-xs text-slate-300 font-mono">
                            {t("researchers.hIndex", { value: String(r.hIndex) })}
                          </span>
                        )}
                      </div>
                      <Link href={`/researchers/${r.id}`}>
                        <h2 className="text-lg font-semibold text-white group-hover:text-indigo-300 transition-colors">
                          {r.user.fullName}
                        </h2>
                      </Link>
                      <p className="text-xs text-indigo-300 mb-2">
                        {r.title} {r.department ? `• ${r.department}` : ""}
                      </p>
                      {r.bio && (
                        <div className="mb-3">
                          <p className="text-sm text-slate-300 line-clamp-3">{r.bio}</p>
                          {isIndic && (
                            <TranslationToggle
                              originalText={r.bio}
                              targetLocale={indicLocale}
                              variant="compact"
                              className="mt-1"
                            />
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        {r.skills.slice(0, 3).map((s) => (
                          <StatusBadge key={s.id} label={s.name} variant="neutral" />
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-700/50 flex items-center justify-between text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1 truncate">
                        <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{r.institution?.name || "Independent"}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        {t("researchers.publications", { count: String(r._count?.publications ?? 0) })}
                      </span>
                    </div>
                  </GlassCard>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-4">
              <p className="text-sm text-slate-400">
                {pagination?.total !== undefined ? `${pagination.total} ${t("nav.researchers").toLowerCase()}` : ""}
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
                  disabled={!pagination?.hasMore || !pagination?.nextCursor}
                  onClick={() => {
                    setPrevCursors((prev) => [...prev, cursor]);
                    setCursor(pagination?.nextCursor);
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
