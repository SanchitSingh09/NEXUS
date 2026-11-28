"use client";

import React, { useState } from "react";
import { FileText, Sparkles, Network, Users, Lightbulb } from "lucide-react";

const PIPELINE_STEPS = [
  {
    id: "problem",
    label: "Societal Problem",
    sub: "Community or institutional field challenge",
    icon: FileText,
    detail: "Submitted with geography, urgency, and real-world context.",
  },
  {
    id: "discovery",
    label: "Intelligent Discovery",
    sub: "Semantic analysis & domain extraction",
    icon: Sparkles,
    detail: "Identifies underlying concepts, SDGs, and technical skills beyond exact keywords.",
  },
  {
    id: "indexing",
    label: "Knowledge Matching",
    sub: "Hybrid index & cross-disciplinary links",
    icon: Network,
    detail: "Matches against indexed academic publications, university labs, and industry experts.",
  },
  {
    id: "collaboration",
    label: "Collaboration",
    sub: "Researchers, universities & industry",
    icon: Users,
    detail: "Stakeholders review evidence-backed matches and form multidisciplinary teams.",
  },
  {
    id: "solution",
    label: "Potential Solution",
    sub: "Co-developed practical outcomes",
    icon: Lightbulb,
    detail: "Translates research knowledge into grounded field interventions.",
  },
];

export function HeroNetworkDiagram() {
  const [activeId, setActiveId] = useState<string>("discovery");
  const active = PIPELINE_STEPS.find((s) => s.id === activeId) ?? PIPELINE_STEPS[1];

  return (
    <div
      className="rounded-2xl border border-slate-800 bg-slate-950/80 p-6 shadow-xl"
      aria-label="Platform problem-to-solution ecosystem diagram"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-5">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Knowledge Discovery Pipeline
        </span>
        <span className="text-xs text-indigo-300 font-medium">Interactive Overview</span>
      </div>

      <div className="space-y-2.5">
        {PIPELINE_STEPS.map((step, idx) => {
          const Icon = step.icon;
          const isActive = step.id === activeId;
          return (
            <div key={step.id} className="relative">
              <button
                type="button"
                onClick={() => setActiveId(step.id)}
                onMouseEnter={() => setActiveId(step.id)}
                className={`w-full text-left flex items-center gap-3.5 p-3 rounded-xl border transition-colors ${
                  isActive
                    ? "bg-indigo-950/60 border-indigo-500/50 text-white"
                    : "bg-slate-900/50 border-slate-800/80 text-slate-300 hover:border-slate-700"
                }`}
              >
                <span
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                    isActive
                      ? "bg-indigo-600/30 border-indigo-400/50 text-indigo-200"
                      : "bg-slate-800/80 border-slate-700 text-slate-400"
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold truncate">{step.label}</span>
                    <span className="text-[11px] font-mono text-slate-500">0{idx + 1}</span>
                  </div>
                  <p className="text-xs text-slate-400 truncate">{step.sub}</p>
                </div>
              </button>
              {idx < PIPELINE_STEPS.length - 1 && (
                <div className="ml-7 h-2.5 w-px bg-slate-700/80" aria-hidden="true" />
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-5 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
        <p className="text-xs font-medium text-indigo-300 mb-1">{active.label}</p>
        <p className="text-xs text-slate-300 leading-relaxed">{active.detail}</p>
      </div>
    </div>
  );
}
