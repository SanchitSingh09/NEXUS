"use client";

import React, { useState, useMemo } from "react";
import { Table, Grid, Info } from "lucide-react";

export type AttentionData = {
  model: string;
  session_id: string;
  num_layers: number;
  num_heads: number;
  tokens: Array<{ index: number; text: string; is_special: boolean }>;
  selected: { layer: number; head: number | "mean" };
  matrix: number[][];
  token_importance: number[];
  top_links: Array<{ from: number; to: number; weight: number }>;
  special_token_share: number;
  truncated: boolean;
  layer_summary: Array<{ layer: number; entropy_mean: number; special_token_share: number }>;
  notable_layers: Array<{ kind: string; layer: number; value: number; description: string }>;
  caveats: string[];
};

export function AttentionHeatmap({
  data,
  layer,
  head,
  onLayerChange,
  onHeadChange,
}: {
  data: AttentionData;
  layer: number;
  head: number | "mean";
  onLayerChange: (layer: number) => void;
  onHeadChange: (head: number | "mean") => void;
}) {
  const [hideSpecial, setHideSpecial] = useState(true);
  const [focusToken, setFocusToken] = useState<number | null>(null);
  const [pinnedToken, setPinnedToken] = useState<number | null>(null);
  const [viewAsTable, setViewAsTable] = useState(false);

  const visibleIndices = useMemo(
    () =>
      data.tokens
        .filter((t) => (!hideSpecial ? true : !t.is_special))
        .map((t) => t.index),
    [data.tokens, hideSpecial]
  );

  const activeRow = pinnedToken ?? focusToken;

  const strongestForActive = useMemo(() => {
    if (activeRow === null || !data.matrix[activeRow]) return [];
    return visibleIndices
      .map((colIdx) => ({ colIdx, weight: data.matrix[activeRow][colIdx] ?? 0 }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 5);
  }, [activeRow, data.matrix, visibleIndices]);

  return (
    <div className="space-y-5">
      {/* Persistent Caveat Banner */}
      <div
        role="note"
        className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-100 space-y-1"
      >
        <div className="font-semibold flex items-center gap-1.5">
          <Info className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
          Important Limitations of Attention Visualisation
        </div>
        <ul className="list-disc pl-5 space-y-0.5 text-amber-200/90">
          {data.caveats.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </div>

      {data.truncated && (
        <div className="text-xs px-3 py-1.5 rounded-lg bg-indigo-950/60 border border-indigo-500/30 text-indigo-200">
          Showing the first {data.tokens.length} tokens (64-token cap for interactive heatmap).
        </div>
      )}

      {/* Token Importance Strip */}
      <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-700/50 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-200">
            Words the model attends to most (illustrative)
          </span>
          <span className="text-[11px] text-slate-400">
            Low → High normalised received attention (special tokens excluded)
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {data.tokens
            .filter((t) => !t.is_special)
            .map((t) => {
              const imp = data.token_importance[t.index] ?? 0;
              const alpha = Math.max(0.08, Math.min(0.85, imp));
              return (
                <button
                  key={t.index}
                  type="button"
                  onClick={() => setPinnedToken(pinnedToken === t.index ? null : t.index)}
                  style={{ backgroundColor: `rgba(99, 102, 241, ${alpha})` }}
                  className="px-2 py-0.5 rounded text-xs text-white border border-indigo-400/30 transition-colors"
                  title={`Importance: ${imp.toFixed(2)}`}
                >
                  {t.text}
                </button>
              );
            })}
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-900/50 border border-slate-700/40">
        <div>
          <label htmlFor="attn-layer" className="block text-xs text-slate-300 mb-1">
            Layer: <strong className="text-white">{layer}</strong> (0–{data.num_layers - 1})
          </label>
          <input
            id="attn-layer"
            type="range"
            min={0}
            max={data.num_layers - 1}
            value={layer}
            onChange={(e) => onLayerChange(parseInt(e.target.value))}
            className="w-full accent-indigo-500"
          />
        </div>

        <div>
          <label htmlFor="attn-head" className="block text-xs text-slate-300 mb-1">
            Attention Head
          </label>
          <select
            id="attn-head"
            value={head === "mean" ? "mean" : String(head)}
            onChange={(e) => onHeadChange(e.target.value === "mean" ? "mean" : parseInt(e.target.value))}
            className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
          >
            <option value="mean">Average (all {data.num_heads} heads)</option>
            {Array.from({ length: data.num_heads }).map((_, i) => (
              <option key={i} value={i}>
                Head {i + 1}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="attn-focus" className="block text-xs text-slate-300 mb-1">
            Focus Token
          </label>
          <select
            id="attn-focus"
            value={pinnedToken ?? ""}
            onChange={(e) => setPinnedToken(e.target.value === "" ? null : parseInt(e.target.value))}
            className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
          >
            <option value="">None (hover any row)</option>
            {visibleIndices.map((idx) => (
              <option key={idx} value={idx}>
                [{idx}] {data.tokens[idx]?.text}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={hideSpecial}
              onChange={(e) => setHideSpecial(e.target.checked)}
              className="rounded border-slate-500 bg-slate-800 text-indigo-500"
            />
            Hide special tokens
          </label>
          <button
            type="button"
            onClick={() => setViewAsTable((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-600 text-xs text-slate-200 hover:bg-slate-800"
          >
            {viewAsTable ? <Grid className="w-3.5 h-3.5" aria-hidden="true" /> : <Table className="w-3.5 h-3.5" aria-hidden="true" />}
            {viewAsTable ? "View as Heatmap" : "View as Table"}
          </button>
        </div>
      </div>

      {/* Strongest links readout */}
      {activeRow !== null && strongestForActive.length > 0 && (
        <div className="text-xs text-slate-200 p-2.5 rounded-lg bg-indigo-950/40 border border-indigo-500/30 flex flex-wrap items-center gap-2">
          <span className="font-semibold">
            Strongest targets from &ldquo;{data.tokens[activeRow]?.text}&rdquo;:
          </span>
          {strongestForActive.map((item) => (
            <span key={item.colIdx} className="px-2 py-0.5 rounded bg-slate-800 text-indigo-200 font-mono">
              {data.tokens[item.colIdx]?.text} ({(item.weight * 100).toFixed(1)}%)
            </span>
          ))}
        </div>
      )}

      {/* Heatmap or Accessible Table Fallback */}
      {viewAsTable ? (
        <div className="overflow-auto max-h-96 rounded-xl border border-slate-700/60">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="sticky top-0 bg-slate-900 text-slate-200">
              <tr>
                <th className="p-2 border border-slate-700/50">Query \ Key</th>
                {visibleIndices.map((colIdx) => (
                  <th key={colIdx} className="p-2 border border-slate-700/50 font-mono">
                    {data.tokens[colIdx]?.text}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleIndices.map((rowIdx) => (
                <tr key={rowIdx}>
                  <th className="p-2 border border-slate-700/50 bg-slate-900/90 font-mono sticky left-0">
                    {data.tokens[rowIdx]?.text}
                  </th>
                  {visibleIndices.map((colIdx) => {
                    const w = data.matrix[rowIdx]?.[colIdx] ?? 0;
                    return (
                      <td key={colIdx} className="p-1.5 border border-slate-800 font-mono text-slate-300">
                        {w.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          role="img"
          aria-label={`Attention weight matrix for layer ${layer}, head ${head}. ${visibleIndices.length} tokens shown.`}
          className="overflow-auto max-h-96 rounded-xl border border-slate-700/60 bg-slate-950/60 p-2"
        >
          <div className="inline-block min-w-max">
            {/* Column Headers */}
            <div className="flex sticky top-0 z-10 bg-slate-950/95 pb-1">
              <div className="w-24 shrink-0" />
              {visibleIndices.map((colIdx) => (
                <div
                  key={colIdx}
                  className="w-7 text-[10px] font-mono text-slate-300 -rotate-45 origin-bottom-left h-12 flex items-end justify-start truncate"
                  title={data.tokens[colIdx]?.text}
                >
                  {data.tokens[colIdx]?.text}
                </div>
              ))}
            </div>

            {/* Rows */}
            {visibleIndices.map((rowIdx) => {
              const isHighlighted = activeRow === rowIdx;
              return (
                <div
                  key={rowIdx}
                  onMouseEnter={() => setFocusToken(rowIdx)}
                  onMouseLeave={() => setFocusToken(null)}
                  onClick={() => setPinnedToken(pinnedToken === rowIdx ? null : rowIdx)}
                  className={`flex items-center cursor-pointer ${
                    isHighlighted ? "ring-1 ring-cyan-400 bg-slate-800/40" : ""
                  }`}
                >
                  <div
                    className="w-24 shrink-0 pr-2 text-right text-[11px] font-mono text-slate-200 truncate sticky left-0 bg-slate-950/95"
                    title={data.tokens[rowIdx]?.text}
                  >
                    {data.tokens[rowIdx]?.text}
                  </div>
                  {visibleIndices.map((colIdx) => {
                    const weight = data.matrix[rowIdx]?.[colIdx] ?? 0;
                    const opacity = Math.min(1, Math.sqrt(weight) * 1.15);
                    return (
                      <div
                        key={colIdx}
                        style={{ backgroundColor: `rgba(34, 211, 238, ${opacity})` }}
                        className="w-7 h-5 border border-slate-900/50 shrink-0"
                        title={`${data.tokens[rowIdx]?.text} → ${data.tokens[colIdx]?.text}: ${weight.toFixed(4)}`}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Notable Layers */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {data.notable_layers.map((nl) => (
          <div key={nl.kind} className="p-3 rounded-xl bg-slate-900/60 border border-slate-700/50 space-y-1">
            <div className="text-xs font-semibold text-indigo-300 uppercase tracking-wide">
              {nl.kind === "most_focused" ? "Most Focused Layer" : "Highest Special-Token Share"} (Layer {nl.layer})
            </div>
            <p className="text-xs text-slate-300">{nl.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
