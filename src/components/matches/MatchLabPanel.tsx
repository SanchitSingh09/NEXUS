"use client";

import React, { useState } from "react";
import { Download, Play } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassPrimitives";

type ProblemOpt = { id: string; title: string };
type RunResult = {
  id: string;
  problemId: string;
  status: string;
  params?: Record<string, unknown>;
  stats?: {
    candidates?: number;
    reranked?: boolean;
    generated?: number;
    verified_claims?: number;
    dropped_claims?: number;
    dropped_claim_details?: Array<{ profile_id: string; claim: { text?: string }; reason?: string }>;
    timings_ms?: Record<string, number>;
  };
};

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export function MatchLabPanel({ problems }: { problems: ProblemOpt[] }) {
  const [selectedProblem, setSelectedProblem] = useState<string>(problems[0]?.id ?? "");
  const [rerankStrategy, setRerankStrategy] = useState<"cross_encoder" | "none">("cross_encoder");
  const [genVariant, setGenVariant] = useState<"g1" | "g2">("g1");
  const [runs, setRuns] = useState<RunResult[]>([]);
  const [busy, setBusy] = useState(false);

  const runExperiment = async () => {
    if (!selectedProblem) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/problems/${selectedProblem}/matches/run`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": getCsrfToken(),
        },
        body: JSON.stringify({
          k: 5,
          force_refresh: true,
          rerank_strategy: rerankStrategy,
          generation_variant: genVariant,
        }),
      });
      if (!res.ok) return;
      const json = await res.json();
      const runId = json.data?.run_id as string;
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 800));
        const rRes = await fetch(`/api/v1/admin/match-runs/${runId}`);
        if (rRes.ok) {
          const rJson = await rRes.json();
          const runData = rJson.data as RunResult;
          if (runData.status === "done" || runData.status === "partial" || runData.status === "failed") {
            setRuns((prev) => [runData, ...prev].slice(0, 6));
            break;
          }
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const header = "run_id,problem_id,status,rerank_strategy,variant,candidates,verified_claims,dropped_claims,total_ms";
    const rows = runs.map((r) =>
      [
        r.id,
        r.problemId,
        r.status,
        r.params?.rerank_strategy ?? "",
        r.params?.generation_variant ?? "",
        r.stats?.candidates ?? 0,
        r.stats?.verified_claims ?? 0,
        r.stats?.dropped_claims ?? 0,
        r.stats?.timings_ms?.total_ms ?? 0,
      ].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "match-lab-runs.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <GlassCard className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">Match Lab (Side-by-Side Pipeline Comparison)</h2>
        {runs.length > 0 && (
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <select
          aria-label="Select problem"
          value={selectedProblem}
          onChange={(e) => setSelectedProblem(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
        >
          {problems.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>

        <select
          aria-label="Reranker toggle"
          value={rerankStrategy}
          onChange={(e) => setRerankStrategy(e.target.value as "cross_encoder" | "none")}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
        >
          <option value="cross_encoder">Reranker: ON (cross-encoder)</option>
          <option value="none">Reranker: OFF (baseline)</option>
        </select>

        <select
          aria-label="Generation variant"
          value={genVariant}
          onChange={(e) => setGenVariant(e.target.value as "g1" | "g2")}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
        >
          <option value="g1">Variant: G1 (Single call)</option>
          <option value="g2">Variant: G2 (Extract-then-write)</option>
        </select>

        <button
          type="button"
          onClick={() => void runExperiment()}
          disabled={busy || !selectedProblem}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          {busy ? "Running..." : "Run Pipeline"}
        </button>
      </div>

      {runs.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {runs.slice(0, 2).map((r) => (
            <div key={r.id} className="p-4 rounded-xl bg-slate-900/60 border border-slate-700 text-xs space-y-2">
              <div className="flex justify-between text-white font-semibold">
                <span>Run {r.id.slice(0, 8)}</span>
                <span>{r.status}</span>
              </div>
              <p className="text-slate-300">
                Reranker: {String(r.params?.rerank_strategy)} · Variant: {String(r.params?.generation_variant)}
              </p>
              <p className="text-slate-300">
                Verified claims: {r.stats?.verified_claims ?? 0} · Dropped claims: {r.stats?.dropped_claims ?? 0} · Total ms:{" "}
                {r.stats?.timings_ms?.total_ms ?? 0}
              </p>
              {(r.stats?.dropped_claim_details ?? []).length > 0 && (
                <div className="pt-2 border-t border-slate-800 space-y-1">
                  <p className="text-rose-300 font-medium">Dropped Claims:</p>
                  {r.stats?.dropped_claim_details?.map((dc, idx) => (
                    <p key={idx} className="text-slate-400">
                      [{dc.reason}] {dc.claim?.text}
                    </p>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  );
}
