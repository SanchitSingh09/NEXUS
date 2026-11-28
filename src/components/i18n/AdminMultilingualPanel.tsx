"use client";

import React, { useEffect, useState } from "react";
import { Globe, Languages, CheckCircle2 } from "lucide-react";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";
import { apiClient } from "@/lib/api/client";

type I18nOverview = {
  coverage: Record<string, { total: number; translated: number; tier: string; nativeReviewed: boolean }>;
  pendingTranslations: Array<{ id: string; sourceLang: string; targetLang: string; text: string; status: string }>;
};

export function AdminMultilingualPanel() {
  const [data, setData] = useState<I18nOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiClient
      .get<I18nOverview>("/admin/i18n")
      .then((res) => {
        if (active) setData(res.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const reviewTranslation = async (translationId: string, approve: boolean) => {
    await apiClient.patch("/admin/i18n", { action: "review_translation", translationId, approve });
    const res = await apiClient.get<I18nOverview>("/admin/i18n");
    setData(res.data);
  };

  return (
    <div className="space-y-6">
      <GlassCard className="p-5 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Globe className="w-5 h-5 text-indigo-400" />
            Multilingual Coverage, Tier Gates & Translation Review
          </h2>
          <p className="text-xs text-slate-400">
            Languages stay &ldquo;experimental&rdquo; until equity gates pass and native reviewers sign off.
          </p>
        </div>
      </GlassCard>

      {loading && <p className="text-sm text-slate-400">Loading multilingual telemetry...</p>}

      {data && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {Object.entries(data.coverage).map(([code, c]) => (
            <GlassCard key={code} className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-semibold text-white">{code}</span>
                <StatusBadge label={c.tier} variant={c.tier === "supported" ? "success" : "warning"} />
              </div>
              <p className="text-xs text-slate-300">
                UI Strings: {c.translated}/{c.total} ({Math.round((c.translated / Math.max(1, c.total)) * 100)}%)
              </p>
              <p className="text-xs text-slate-400">
                Native Reviewer Sign-off: {c.nativeReviewed ? "Yes" : "Pending (stays experimental)"}
              </p>
            </GlassCard>
          ))}
        </div>
      )}

      {data && (
        <GlassCard className="p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Languages className="w-4 h-4 text-cyan-400" />
            Translation Review Queue
          </h3>
          {data.pendingTranslations.length === 0 ? (
            <p className="text-xs text-slate-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              No pending machine translations awaiting review.
            </p>
          ) : (
            <div className="space-y-2">
              {data.pendingTranslations.map((t) => (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded bg-slate-950/60 text-xs">
                  <div>
                    <span className="font-mono text-indigo-300">{t.sourceLang} -&gt; {t.targetLang}</span> ·{" "}
                    <span className="text-slate-200">{t.text.slice(0, 120)}</span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void reviewTranslation(t.id, true)}
                      className="px-2 py-1 rounded bg-emerald-700 text-white"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void reviewTranslation(t.id, false)}
                      className="px-2 py-1 rounded bg-rose-700 text-white"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}
    </div>
  );
}
