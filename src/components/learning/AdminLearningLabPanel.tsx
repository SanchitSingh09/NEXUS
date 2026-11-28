"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type ModelRow = {
  id: string;
  name: string;
  version: string;
  status: string;
  notes?: string | null;
  metrics?: {
    eval?: {
      ndcg_5?: number;
      ndcg_5_ci95?: number[];
      paired_ndcg5_delta?: number;
      top3_concentration?: number;
      latency_30_cands_ms?: number;
    };
    gates?: { passed?: boolean; reasons?: string[] };
  };
};

type LearningStatus = {
  mode: string;
  active_ranker: string;
  counts: { impressions: Record<string, number>; events: Record<string, number> };
  models: ModelRow[];
};

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export function AdminLearningLabPanel() {
  const [status, setStatus] = useState<LearningStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [reviewerNote, setReviewerNote] = useState("Verified offline metrics and gates");
  const [banner, setBanner] = useState<string | null>(null);

  const refresh = () => {
    fetch("/api/v1/admin/learning")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.data && setStatus(j.data))
      .catch(() => {});
  };

  useEffect(() => {
    refresh();
  }, []);

  const runAction = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/v1/admin/learning", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfToken() },
        body: JSON.stringify(payload),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner(j?.error?.message || "Action failed");
      } else {
        setBanner(`Completed action: ${String(payload.action)}`);
        refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const realEvs = status?.counts?.events?.real ?? 0;
  const synEvs = status?.counts?.events?.synthetic ?? 0;

  return (
    <GlassCard className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Learning Lab (Learning-to-Rank &amp; Safe Rollout)</h2>
          <p className="text-xs text-slate-300">
            Mode: <span className="text-indigo-300 font-medium">{status?.mode ?? "off"}</span> · Active Ranker:{" "}
            <span className="text-white font-medium">{status?.active_ranker ?? "baseline_v1.0"}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: "simulate", problems: 120, seed: 7 })}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
          >
            <Play className="w-3.5 h-3.5" />
            Simulate Synthetic
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: "train", source: "synthetic" })}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs text-white"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Train Candidates
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: "rollback" })}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-xs text-white"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Rollback to Baseline
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-700 flex justify-between items-center">
          <span className="text-slate-300">Real Feedback Events</span>
          <StatusBadge label={`${realEvs} real`} variant={realEvs >= 300 ? "success" : "warning"} />
        </div>
        <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-700 flex justify-between items-center">
          <span className="text-slate-300">Synthetic Events (Pipeline Validation Only)</span>
          <StatusBadge label={`${synEvs} synthetic`} variant="info" />
        </div>
      </div>

      {realEvs < 300 && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Real-data sample gate (min 40 problems, 300 labelled pairs, 60 positives) is not met; synthetic results are for pipeline validation only.</span>
        </div>
      )}

      {banner && <p className="text-xs text-indigo-200">{banner}</p>}

      <div className="flex items-center gap-2 text-xs">
        <label htmlFor="rev-note" className="text-slate-300">Reviewer note for promotion:</label>
        <input
          id="rev-note"
          type="text"
          value={reviewerNote}
          onChange={(e) => setReviewerNote(e.target.value)}
          className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-700 text-slate-300">
            <tr>
              <th className="p-2">Model</th>
              <th className="p-2">Status</th>
              <th className="p-2">NDCG@5 (95% CI)</th>
              <th className="p-2">Delta vs Base</th>
              <th className="p-2">Latency (30)</th>
              <th className="p-2">Gates</th>
              <th className="p-2">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-200">
            {(status?.models ?? []).map((m) => {
              const ev = m.metrics?.eval;
              const gt = m.metrics?.gates;
              return (
                <tr key={m.id}>
                  <td className="p-2 font-medium">{m.name} ({m.notes})</td>
                  <td className="p-2"><StatusBadge label={m.status} variant={m.status === "active" ? "success" : "neutral"} /></td>
                  <td className="p-2">{ev?.ndcg_5 ?? "-"} {ev?.ndcg_5_ci95 ? `[${ev.ndcg_5_ci95[0]}, ${ev.ndcg_5_ci95[1]}]` : ""}</td>
                  <td className="p-2">{ev?.paired_ndcg5_delta ?? 0}</td>
                  <td className="p-2">{ev?.latency_30_cands_ms ?? "-"} ms</td>
                  <td className="p-2">
                    {gt?.passed ? (
                      <span className="text-emerald-400 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Pass</span>
                    ) : (
                      <span className="text-rose-300" title={(gt?.reasons ?? []).join("; ")}>Blocked</span>
                    )}
                  </td>
                  <td className="p-2">
                    <button
                      type="button"
                      disabled={busy || !gt?.passed || m.status === "active"}
                      onClick={() => void runAction({ action: "promote", modelId: m.id, reviewerNote })}
                      className="px-2.5 py-1 rounded bg-indigo-600 disabled:opacity-40 text-white"
                    >
                      Promote
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </GlassCard>
  );
}
