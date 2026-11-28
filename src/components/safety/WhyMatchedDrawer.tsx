"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

type WhyMatchedData = {
  match_id: string;
  plain_summary: string;
  score_breakdown: Record<string, number>;
  citations: Array<{ source_id: string; snippet: string }>;
  counterfactual_hints: string[];
  abstention: boolean;
  abstention_reason: string | null;
  faithfulness_score: number;
  policy_version: string;
};

export function WhyMatchedDrawer({
  matchId,
  onClose,
  onContest,
}: {
  matchId: string | null;
  onClose: () => void;
  onContest: (matchId: string) => void;
}) {
  const [data, setData] = useState<WhyMatchedData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = Boolean(matchId && data?.match_id !== matchId && !error);

  useEffect(() => {
    if (!matchId) return;
    let active = true;
    fetch(`/api/v1/matches/${matchId}/why`)
      .then((r) => r.json())
      .then((res) => {
        if (!active) return;
        if (res?.data) {
          setData(res.data as WhyMatchedData);
          setError(null);
        } else {
          setError("Could not load match explanation.");
        }
      })
      .catch(() => {
        if (active) setError("Network error loading explanation.");
      });
    return () => {
      active = false;
    };
  }, [matchId]);

  if (!matchId) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-slate-900 border-l border-slate-700 p-6 overflow-y-auto space-y-5 text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Info className="w-5 h-5 text-indigo-400" />
            Why was I matched?
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close explanation drawer"
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading && <p className="text-sm text-slate-400">Loading 3-level explanation...</p>}
        {error && <p className="text-sm text-rose-400">{error}</p>}

        {data && !loading && (
          <div className="space-y-5">
            {data.abstention && (
              <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-700/50 text-amber-200 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Abstention ({data.abstention_reason})</p>
                  <p>Not enough verified evidence to make a strong claim.</p>
                </div>
              </div>
            )}

            <section className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                1. Plain-Language Summary
              </h3>
              <p className="text-sm text-slate-200 leading-relaxed">{data.plain_summary}</p>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                2. Feature Breakdown & Grounded Citations
              </h3>
              <div className="space-y-1.5">
                {Object.entries(data.score_breakdown).map(([k, v]) => (
                  <div key={k} className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>{k.replace(/_/g, " ")}</span>
                      <span>{(Number(v) * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-indigo-500 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, Number(v) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              {data.citations.length > 0 && (
                <div className="pt-2 space-y-2">
                  {data.citations.map((c, idx) => (
                    <div key={`${c.source_id}-${idx}`} className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs">
                      <span className="text-indigo-300 font-mono">[{c.source_id.slice(0, 8)}]</span>{" "}
                      <span className="text-slate-300">{c.snippet}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                3. What Would Change This Match?
              </h3>
              <ul className="list-disc pl-5 space-y-1 text-xs text-slate-300">
                {data.counterfactual_hints.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </section>

            <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Faithfulness: {(data.faithfulness_score * 100).toFixed(0)}% ({data.policy_version})
              </span>
              <button
                type="button"
                onClick={() => onContest(data.match_id)}
                className="px-3 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white font-medium"
              >
                Contest this match
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
