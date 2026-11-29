"use client";

import React, { useState } from "react";
import { Database, RefreshCw, Play, Pause, RotateCcw } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type IngestionOverview = {
  counts: {
    researcher_profiles: number;
    expert_profiles: number;
    publications: number;
    projects: number;
    institutions: number;
    demonstration_researchers: number;
    demonstration_publications: number;
    verified_external_publications: number;
    verified_external_researchers: number;
    verified_external_institutions: number;
  };
  sources: Array<{
    name: string;
    base_url: string;
    licence: string;
    rate_limit?: string | null;
    attribution: string;
    enabled: boolean;
    updated_at: string;
  }>;
  jobs: Array<{
    id: string;
    source: string;
    type: string;
    status: string;
    counters?: Record<string, unknown> | null;
    started_at?: string | null;
    finished_at?: string | null;
    error?: string | null;
  }>;
};

export function AdminResearchDataPanel() {
  const { showToast } = useAuth();
  const overview = useApiQuery<IngestionOverview>("/admin/ingestion");
  const [busy, setBusy] = useState(false);

  const runAction = async (action: string, extra?: Record<string, unknown>) => {
    setBusy(true);
    try {
      await apiClient.post("/admin/ingestion", { action, ...extra });
      showToast(`Ingestion action "${action}" submitted.`, "success");
      overview.refetch();
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Action failed.", "error");
    } finally {
      setBusy(false);
    }
  };

  const c = overview.data?.counts;

  return (
    <GlassCard className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Database className="w-5 h-5 text-indigo-300" aria-hidden="true" />
            Research Data &amp; Provenance Administration
          </h2>
          <p className="text-xs text-slate-300">
            Live PostgreSQL record provenance breakdown, OpenAlex/Crossref/ROR connectors, and ingestion controls.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction("run", { target_works: 100 })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            Import 100 Works
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction("rebuild_index")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 text-xs font-medium"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Rebuild Search Index
          </button>
        </div>
      </div>

      {c && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-slate-400">Researchers</div>
            <div className="text-lg font-bold text-white">{c.researcher_profiles}</div>
            <div className="text-[11px] text-emerald-300">{c.verified_external_researchers} external</div>
            <div className="text-[11px] text-slate-400">{c.demonstration_researchers} demo seed</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-slate-400">Publications</div>
            <div className="text-lg font-bold text-white">{c.publications}</div>
            <div className="text-[11px] text-emerald-300">{c.verified_external_publications} external</div>
            <div className="text-[11px] text-slate-400">{c.demonstration_publications} demo seed</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-slate-400">Institutions</div>
            <div className="text-lg font-bold text-white">{c.institutions}</div>
            <div className="text-[11px] text-emerald-300">{c.verified_external_institutions} external</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-slate-400">Industry Experts</div>
            <div className="text-lg font-bold text-white">{c.expert_profiles}</div>
            <div className="text-[11px] text-slate-400">Not auto-generated</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-slate-400">Projects</div>
            <div className="text-lg font-bold text-white">{c.projects}</div>
            <div className="text-[11px] text-slate-400">Demo/user records</div>
          </div>
        </div>
      )}

      {overview.data?.sources && overview.data.sources.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-200">External Data Providers</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {overview.data.sources.map((s) => (
              <div key={s.name} className="p-3 rounded-lg bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-white uppercase">{s.name}</div>
                  <div className="text-[11px] text-slate-400">{s.licence} · {s.rate_limit || "Public API"}</div>
                </div>
                <StatusBadge label={s.enabled ? "Active" : "Optional"} variant={s.enabled ? "success" : "neutral"} />
              </div>
            ))}
          </div>
        </div>
      )}

      {overview.data?.jobs && overview.data.jobs.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-200">Recent Ingestion Runs</h3>
          <div className="space-y-1.5 text-xs">
            {overview.data.jobs.slice(0, 6).map((j) => (
              <div key={j.id} className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-medium text-white">{j.source}</span>{" "}
                  <span className="text-slate-400">({j.type})</span>
                  {j.counters && (
                    <span className="ml-2 text-[11px] text-slate-300">
                      pubs: +{String(j.counters.inserted_publications ?? 0)} · researchers: +{String(j.counters.inserted_researchers ?? 0)} · crossref: {String(j.counters.crossref_verified ?? 0)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    label={j.status}
                    variant={j.status === "completed" ? "success" : j.status === "failed" ? "danger" : "warning"}
                  />
                  {j.status === "running" && (
                    <button
                      type="button"
                      onClick={() => void runAction("pause", { job_id: j.id })}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-700 text-white text-[11px]"
                    >
                      <Pause className="w-3 h-3" /> Pause
                    </button>
                  )}
                  {(j.status === "paused" || j.status === "partial") && (
                    <button
                      type="button"
                      onClick={() => void runAction("resume", { job_id: j.id })}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-700 text-white text-[11px]"
                    >
                      <RotateCcw className="w-3 h-3" /> Resume
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </GlassCard>
  );
}
