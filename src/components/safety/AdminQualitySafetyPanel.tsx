"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertOctagon, CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";
import { apiClient } from "@/lib/api/client";

type SafetyOverview = {
  openModeration: number;
  openContests: number;
  guardrailCounts: Array<{ action: string; checkName: string; _count: { _all: number } }>;
  evalRuns: Array<{ id: string; suite: string; gitCommit: string; status: string; startedAt: string }>;
  aiQuality?: {
    policy_version?: string;
    safe_mode?: { enabled?: boolean; reason?: string | null };
    eval_summary?: { suites?: Record<string, unknown> };
    fairness_summary?: { exposure_gini_baseline?: number; counterfactual_probes?: Record<string, { n_pairs: number }> };
  };
};

type ModerationData = {
  queue: Array<{ id: string; entityType: string; entityId: string; reasonCode: string; status: string; notes?: string }>;
  contests: Array<{ id: string; matchId?: string; reasonCode: string; status: string; description: string }>;
};

export function AdminQualitySafetyPanel() {
  const [safety, setSafety] = useState<SafetyOverview | null>(null);
  const [mod, setMod] = useState<ModerationData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    try {
      const [sRes, mRes] = await Promise.all([
        apiClient.get<SafetyOverview>("/admin/safety"),
        apiClient.get<ModerationData>("/admin/moderation"),
      ]);
      setSafety(sRes.data);
      setMod(mRes.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.get<SafetyOverview>("/admin/safety"),
      apiClient.get<ModerationData>("/admin/moderation"),
    ])
      .then(([sRes, mRes]) => {
        if (!active) return;
        setSafety(sRes.data);
        setMod(mRes.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleSafeMode = async (enabled: boolean) => {
    await apiClient.post("/admin/safety", {
      action: "safe_mode",
      enabled,
      reason: enabled ? "Admin enabled Safe Mode from Safety Console" : null,
    });
    await loadAll();
  };

  const resolveModItem = async (id: string, status: "resolved" | "dismissed", resolution: "approved" | "removed") => {
    await apiClient.patch("/admin/moderation", { id, status, resolution });
    await loadAll();
  };

  const safeModeEnabled = Boolean(safety?.aiQuality?.safe_mode?.enabled);

  return (
    <div className="space-y-6">
      <GlassCard className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-400" />
            Quality, Safety & Guardrails Console
          </h2>
          <p className="text-xs text-slate-400">
            Policy: {safety?.aiQuality?.policy_version ?? "v1.0"} · Open Moderation: {safety?.openModeration ?? 0} · Open Contests: {safety?.openContests ?? 0}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void toggleSafeMode(!safeModeEnabled)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
              safeModeEnabled ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"
            }`}
          >
            <AlertOctagon className="w-3.5 h-3.5" />
            {safeModeEnabled ? "Disable Safe Mode" : "Enable Safe Mode"}
          </button>
        </div>
      </GlassCard>

      {loading && <p className="text-sm text-slate-400">Loading safety telemetry...</p>}

      {safety && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <GlassCard className="p-4 space-y-3">
            <h3 className="text-sm font-semibold text-white">Recent Evaluation Runs</h3>
            {safety.evalRuns.length === 0 ? (
              <p className="text-xs text-slate-400">No persisted eval runs yet.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {safety.evalRuns.slice(0, 6).map((r) => (
                  <div key={r.id} className="flex items-center justify-between p-2 rounded-lg bg-slate-950/60">
                    <span className="text-slate-200 font-mono">{r.suite} ({r.gitCommit})</span>
                    <StatusBadge label={r.status} variant="success" />
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard className="p-4 space-y-3">
            <h3 className="text-sm font-semibold text-white">Fairness & Guardrail Summary</h3>
            <p className="text-xs text-slate-300">
              Exposure Gini:{" "}
              <span className="font-mono text-indigo-300">
                {safety.aiQuality?.fairness_summary?.exposure_gini_baseline?.toFixed(4) ?? "—"}
              </span>{" "}
              ({Object.keys(safety.aiQuality?.fairness_summary?.counterfactual_probes ?? {}).length} probe groups)
            </p>
            <div className="space-y-1 text-xs">
              {safety.guardrailCounts.slice(0, 5).map((g, idx) => (
                <div key={idx} className="flex justify-between text-slate-300">
                  <span>{g.checkName} ({g.action})</span>
                  <span className="font-mono">{g._count._all}</span>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      )}

      {mod && (
        <GlassCard className="p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white">Moderation Queue & Contests</h3>
          {mod.queue.length === 0 ? (
            <p className="text-xs text-slate-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Moderation queue is clear.
            </p>
          ) : (
            <div className="space-y-2">
              {mod.queue.slice(0, 10).map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/60 text-xs">
                  <div>
                    <span className="font-semibold text-slate-200">{item.entityType}</span> ·{" "}
                    <span className="text-amber-300">{item.reasonCode}</span> ·{" "}
                    <span className="text-slate-400">{item.notes ?? item.entityId}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge label={item.status} variant={item.status === "open" ? "warning" : "neutral"} />
                    {item.status === "open" && (
                      <>
                        <button
                          type="button"
                          onClick={() => void resolveModItem(item.id, "resolved", "approved")}
                          className="px-2 py-1 rounded bg-emerald-700 text-white"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void resolveModItem(item.id, "resolved", "removed")}
                          className="px-2 py-1 rounded bg-rose-700 text-white"
                        >
                          Remove
                        </button>
                      </>
                    )}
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
