"use client";

import React, { useState } from "react";
import { GitBranch, Clock } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type SubProblem = {
  label: string;
  description: string;
  required_skills: string[];
  estimated_effort_weeks: number;
  priority: number;
  depends_on: string[];
};

type BreakdownResponse = {
  breakdown: {
    sub_problems: SubProblem[];
    rationale: string;
  };
  meta: {
    prompt_version: string;
    model: string;
    repaired: boolean;
    latency_ms: number;
  };
};

export function ProblemBreakdownCard({
  text,
  title,
  domainSlug,
}: {
  text: string;
  title: string;
  domainSlug?: string;
}) {
  const [data, setData] = useState<BreakdownResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleBreakdown = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.post<BreakdownResponse>("/ai/problems/breakdown", {
        text,
        structure: { title_suggestion: title, domain: domainSlug || "public-safety", required_skills: [] },
      });
      setData(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Unable to generate breakdown.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <GlassCard className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <GitBranch className="w-5 h-5 text-cyan-300" aria-hidden="true" />
            Task Breakdown Helper
          </h2>
          <p className="text-xs text-slate-300">
            Optional AI-suggested decomposition into distinct skill tracks and effort estimates.
          </p>
        </div>
        <button
          type="button"
          onClick={handleBreakdown}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-medium transition-colors"
        >
          {loading ? "Generating breakdown..." : "Break this down into sub-problems"}
        </button>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200">
          {error}
        </div>
      )}

      {data && (
        <div className="space-y-4 pt-2 border-t border-slate-700/50">
          <div className="flex items-center justify-between gap-2">
            <StatusBadge label="AI Suggestion (not binding)" variant="info" />
            <span className="text-xs text-slate-400 font-mono">
              {data.meta.model} • {data.meta.prompt_version}
            </span>
          </div>
          <p className="text-sm text-slate-200">{data.breakdown.rationale}</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.breakdown.sub_problems
              .slice()
              .sort((a, b) => a.priority - b.priority)
              .map((sp) => (
                <div
                  key={sp.label}
                  className="p-4 rounded-xl bg-slate-900/60 border border-slate-700/50 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-indigo-300">Priority {sp.priority}</span>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      {sp.estimated_effort_weeks} wks
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{sp.label}</h3>
                  <p className="text-xs text-slate-300">{sp.description}</p>
                  <div className="flex flex-wrap gap-1">
                    {sp.required_skills.map((sk) => (
                      <StatusBadge key={sk} label={sk} variant="neutral" />
                    ))}
                  </div>
                  {sp.depends_on.length > 0 && (
                    <p className="text-[11px] text-cyan-300">
                      Depends on: {sp.depends_on.join(", ")}
                    </p>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}
    </GlassCard>
  );
}
