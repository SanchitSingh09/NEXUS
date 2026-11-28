"use client";

import React, { useState } from "react";
import { FileText, Sparkles, Network, Users, Lightbulb } from "lucide-react";

const PIPELINE_STEPS = [
  {
    id: "challenge",
    num: "01",
    label: "Societal Challenge",
    sub: "A real-world problem submitted by a community or organisation.",
    icon: FileText,
    detail:
      "Contributors describe a grounded field issue with geography, urgency, and context so it can be discovered beyond local networks.",
  },
  {
    id: "discovery",
    num: "02",
    label: "Intelligent Discovery",
    sub: "Identifying the core themes, context, and relevant domains.",
    icon: Sparkles,
    detail:
      "Semantic analysis extracts domain concepts, sustainable development themes, and technical requirements without relying solely on exact keywords.",
  },
  {
    id: "matching",
    num: "03",
    label: "Knowledge Matching",
    sub: "Discovering related research, expertise, and interdisciplinary connections.",
    icon: Network,
    detail:
      "Hybrid retrieval compares the challenge against indexed publications, research areas, and practitioner profiles with transparent evidence.",
  },
  {
    id: "collaboration",
    num: "04",
    label: "Collaboration",
    sub: "Connecting researchers, institutions, industry, and experts.",
    icon: Users,
    detail:
      "Problem owners and matched specialists review evidence-backed profiles and coordinate multidisciplinary teams.",
  },
  {
    id: "solutions",
    num: "05",
    label: "Potential Solutions",
    sub: "Exploring collaborative approaches to practical outcomes.",
    icon: Lightbulb,
    detail:
      "Academic insight and industrial engineering capacity come together to design, test, and refine grounded interventions.",
  },
];

export function HeroNetworkDiagram() {
  const [activeId, setActiveId] = useState<string>("discovery");
  const active = PIPELINE_STEPS.find((s) => s.id === activeId) ?? PIPELINE_STEPS[1];

  return (
    <div
      className="rounded-2xl border border-slate-800/90 bg-[#050913] p-5 sm:p-6 shadow-2xl shadow-black/40"
      aria-label="Knowledge Discovery Pipeline"
    >
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-3 mb-4">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Knowledge Discovery Pipeline
        </span>
        <span className="text-xs text-indigo-300/90 font-medium">Interactive Overview</span>
      </div>

      <div className="space-y-2">
        {PIPELINE_STEPS.map((step, idx) => {
          const Icon = step.icon;
          const isActive = step.id === activeId;
          return (
            <div key={step.id}>
              <button
                type="button"
                onClick={() => setActiveId(step.id)}
                onFocus={() => setActiveId(step.id)}
                aria-pressed={isActive}
                className={`w-full text-left flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
                  isActive
                    ? "bg-indigo-950/35 border-indigo-500/40 text-white"
                    : "bg-slate-900/65 border-slate-800/90 text-slate-300 hover:border-slate-700 hover:bg-slate-900"
                }`}
              >
                <span
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                    isActive
                      ? "bg-indigo-600/20 border-indigo-400/40 text-indigo-300"
                      : "bg-slate-800/80 border-slate-700/80 text-slate-400"
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold truncate">{step.label}</span>
                    <span
                      className={`text-[11px] font-mono tabular-nums shrink-0 ${
                        isActive ? "text-indigo-300" : "text-slate-500"
                      }`}
                    >
                      {step.num}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 truncate mt-0.5">{step.sub}</p>
                </div>
              </button>
              {idx < PIPELINE_STEPS.length - 1 && (
                <div className="ml-[1.65rem] h-2 w-px bg-slate-800" aria-hidden="true" />
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-4 rounded-xl border border-slate-800/90 bg-slate-900/75 p-4 transition-colors">
        <div className="flex items-center justify-between gap-2 mb-1">
          <p className="text-xs font-semibold text-indigo-300">
            {active.num} — {active.label}
          </p>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">{active.detail}</p>
      </div>
    </div>
  );
}
