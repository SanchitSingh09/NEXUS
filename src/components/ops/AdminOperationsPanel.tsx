"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, Database, RefreshCw, Server, Sliders } from "lucide-react";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";
import { apiClient } from "@/lib/api/client";

type OpsData = {
  dbConnected: boolean;
  flags: {
    assistantEnabled: boolean;
    multiAgentTeamsEnabled: boolean;
    learnedRankerEnabled: boolean;
    maintenanceMode: boolean;
    maintenanceBanner: string;
  };
  aiOps: {
    unavailable?: boolean;
    git_sha?: string;
    degradation?: { level: number; reason: string; manual_override: boolean };
    breakers?: Record<string, { state: string; failures: number; last_error?: string | null }>;
    llm_queue?: { depth: number; max_concurrency: number; shed_count: number };
    cache?: { hit_rate: number; hits: number; misses: number };
    safety_counters?: { canary_leaks: number; unconfirmed_side_effects: number; constraint_violations: number };
  };
  jobs: Array<{ id: string; queue_name: string; job_type: string; status: string; attempts: number }>;
};

export function AdminOperationsPanel() {
  const [data, setData] = useState<OpsData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get<OpsData>("/admin/ops");
      setData(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get<OpsData>("/admin/ops")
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

  const toggleFlag = async (key: keyof OpsData["flags"], val: boolean) => {
    if (!data) return;
    await apiClient.post("/admin/ops", {
      action: "update_flags",
      ...data.flags,
      [key]: val,
    });
    await load();
  };

  const setDegradation = async (level: number | null) => {
    await apiClient.post("/admin/ops", {
      action: "set_degradation",
      level,
      reason: level === null ? null : `manual_level_${level}`,
    });
    await load();
  };

  const runReconcile = async () => {
    await apiClient.post("/admin/ops", { action: "reconcile" });
    await load();
  };

  return (
    <div className="space-y-6">
      <GlassCard className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Server className="w-5 h-5 text-cyan-400" />
            Operations, SLOs & Resilience Console
          </h2>
          <p className="text-xs text-slate-400">
            DB: {data?.dbConnected ? "Connected" : "Checking..."} · Degradation Level:{" "}
            {data?.aiOps?.degradation?.level ?? 0} ({data?.aiOps?.degradation?.reason ?? "normal"})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void runReconcile()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs"
          >
            <Database className="w-3.5 h-3.5" />
            Run Reconcile
          </button>
        </div>
      </GlassCard>

      {loading && <p className="text-sm text-slate-400">Loading operations telemetry...</p>}

      {data && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <GlassCard className="p-4 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              Circuit Breakers & Safety Counters
            </h3>
            <div className="space-y-1.5 text-xs">
              {Object.entries(data.aiOps.breakers ?? {}).map(([name, b]) => (
                <div key={name} className="flex items-center justify-between p-2 rounded bg-slate-950/60">
                  <span className="text-slate-200">{name}</span>
                  <StatusBadge
                    label={`${b.state} (${b.failures} fails)`}
                    variant={b.state === "closed" ? "success" : "warning"}
                  />
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-400">
              Canary leaks: {data.aiOps.safety_counters?.canary_leaks ?? 0} · Unconfirmed side effects:{" "}
              {data.aiOps.safety_counters?.unconfirmed_side_effects ?? 0} · Cache hit rate:{" "}
              {((data.aiOps.cache?.hit_rate ?? 0) * 100).toFixed(1)}%
            </p>
          </GlassCard>

          <GlassCard className="p-4 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-amber-400" />
              Feature Flags & Degradation Controls
            </h3>
            <div className="space-y-2 text-xs">
              {(
                [
                  ["assistantEnabled", "Match Assistant"],
                  ["multiAgentTeamsEnabled", "Multi-Agent Teams"],
                  ["learnedRankerEnabled", "Learned Ranker"],
                  ["maintenanceMode", "Maintenance Mode"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center justify-between p-2 rounded bg-slate-950/60 cursor-pointer">
                  <span className="text-slate-200">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(data.flags[k])}
                    onChange={(e) => void toggleFlag(k, e.target.checked)}
                    className="accent-indigo-500"
                  />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => void setDegradation(null)}
                className="px-2.5 py-1 rounded bg-emerald-700 text-white text-xs"
              >
                Auto (Normal)
              </button>
              <button
                type="button"
                onClick={() => void setDegradation(2)}
                className="px-2.5 py-1 rounded bg-amber-700 text-white text-xs"
              >
                Scores Only (L2)
              </button>
              <button
                type="button"
                onClick={() => void setDegradation(5)}
                className="px-2.5 py-1 rounded bg-rose-700 text-white text-xs"
              >
                Safe Mode (L5)
              </button>
            </div>
          </GlassCard>
        </div>
      )}

      {data && data.jobs.length > 0 && (
        <GlassCard className="p-4 space-y-2">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-indigo-400" />
            Background Job Queue (Recent 30)
          </h3>
          <div className="space-y-1.5 text-xs">
            {data.jobs.slice(0, 10).map((j) => (
              <div key={j.id} className="flex items-center justify-between p-2 rounded bg-slate-950/60">
                <span className="font-mono text-slate-200">
                  [{j.queue_name}] {j.job_type}
                </span>
                <StatusBadge label={`${j.status} (try ${j.attempts})`} variant="neutral" />
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </div>
  );
}
