"use client";

import React, { useState } from "react";

type ConceptNode = {
  label: string;
  category: "Academic Field" | "Research Expertise" | "Industry Capability";
  x: number;
  y: number;
};

type SemanticScenario = {
  id: string;
  challenge: string;
  summary: string;
  nodes: ConceptNode[];
};

const SCENARIOS: SemanticScenario[] = [
  {
    id: "flooding",
    challenge: "Urban Flooding & Drainage",
    summary:
      "A municipal report on seasonal street flooding connects conceptually across hydrology, geospatial mapping, and civil infrastructure—even if the submission never mentions those terms.",
    nodes: [
      { label: "Hydrology", category: "Academic Field", x: 18, y: 20 },
      { label: "Climate Resilience", category: "Academic Field", x: 82, y: 20 },
      { label: "GIS & Spatial Mapping", category: "Research Expertise", x: 14, y: 55 },
      { label: "Environmental Engineering", category: "Research Expertise", x: 86, y: 55 },
      { label: "Urban Infrastructure", category: "Industry Capability", x: 24, y: 86 },
      { label: "Smart Cities & Sensors", category: "Industry Capability", x: 76, y: 86 },
    ],
  },
  {
    id: "water",
    challenge: "Rural Groundwater Fluoride",
    summary:
      "A village water-quality concern links analytical chemistry, low-cost filtration research, and solar-powered community water engineering.",
    nodes: [
      { label: "Water Chemistry", category: "Academic Field", x: 18, y: 20 },
      { label: "Public Health", category: "Academic Field", x: 82, y: 20 },
      { label: "Membrane Filtration", category: "Research Expertise", x: 14, y: 55 },
      { label: "Epidemiology", category: "Research Expertise", x: 86, y: 55 },
      { label: "Solar Pump Systems", category: "Industry Capability", x: 24, y: 86 },
      { label: "Field IoT Diagnostics", category: "Industry Capability", x: 76, y: 86 },
    ],
  },
  {
    id: "agri",
    challenge: "Smallholder Crop Stress",
    summary:
      "Regional crop-loss reports connect agronomy, remote sensing, soil microbiology, and agricultural extension logistics.",
    nodes: [
      { label: "Agronomy", category: "Academic Field", x: 18, y: 20 },
      { label: "Soil Microbiology", category: "Academic Field", x: 82, y: 20 },
      { label: "Remote Sensing", category: "Research Expertise", x: 14, y: 55 },
      { label: "Irrigation Modelling", category: "Research Expertise", x: 86, y: 55 },
      { label: "Precision AgTech", category: "Industry Capability", x: 24, y: 86 },
      { label: "Cold-Chain Logistics", category: "Industry Capability", x: 76, y: 86 },
    ],
  },
];

const CATEGORY_BADGE: Record<ConceptNode["category"], string> = {
  "Academic Field": "border-indigo-500/40 bg-indigo-950/70 text-indigo-200",
  "Research Expertise": "border-cyan-500/40 bg-cyan-950/70 text-cyan-200",
  "Industry Capability": "border-emerald-500/40 bg-emerald-950/70 text-emerald-200",
};

export function SemanticNetworkExplorer() {
  const [selectedId, setSelectedId] = useState<string>("flooding");
  const scenario = SCENARIOS.find((s) => s.id === selectedId) ?? SCENARIOS[0];

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Illustrative semantic challenge examples">
          {SCENARIOS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={s.id === selectedId}
              onClick={() => setSelectedId(s.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                s.id === selectedId
                  ? "bg-indigo-600 border-indigo-500 text-white"
                  : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600"
              }`}
            >
              {s.challenge}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-slate-400">
          Illustrative conceptual map — not live matching output
        </span>
      </div>

      {/* Interactive SVG + positioned semantic nodes */}
      <div className="relative h-72 sm:h-80 w-full rounded-xl border border-slate-800/90 bg-slate-900/60 overflow-hidden">
        <svg
          className="absolute inset-0 w-full h-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {scenario.nodes.map((node) => (
            <line
              key={node.label}
              x1="50"
              y1="52"
              x2={node.x}
              y2={node.y}
              stroke="rgba(99, 102, 241, 0.38)"
              strokeWidth="0.5"
              strokeDasharray="1.5 1.2"
            />
          ))}
        </svg>

        {/* Central challenge node */}
        <div
          className="absolute left-1/2 top-[52%] -translate-x-1/2 -translate-y-1/2 z-10 px-4 py-2.5 rounded-xl bg-indigo-600/90 border border-indigo-400/60 text-white text-xs sm:text-sm font-semibold text-center shadow-lg max-w-[190px]"
        >
          {scenario.challenge}
        </div>

        {/* Connected concept nodes */}
        {scenario.nodes.map((node) => (
          <div
            key={node.label}
            style={{ left: `${node.x}%`, top: `${node.y}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-lg border text-[11px] sm:text-xs font-medium whitespace-nowrap shadow-sm ${CATEGORY_BADGE[node.category]}`}
          >
            {node.label}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">{scenario.summary}</p>
        <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-indigo-400" aria-hidden="true" /> Academic Field
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-cyan-400" aria-hidden="true" /> Research Expertise
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" /> Industry Capability
          </span>
        </div>
      </div>
    </div>
  );
}
