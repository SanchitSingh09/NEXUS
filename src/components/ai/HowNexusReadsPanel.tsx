"use client";

import React, { useState, useEffect, useRef } from "react";
import { Sparkles, ChevronDown, ChevronUp, AlertTriangle, ShieldAlert, BookOpen, RefreshCw } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { StatusBadge } from "@/components/ui/GlassPrimitives";
import { AttentionHeatmap, type AttentionData } from "./AttentionHeatmap";
import { LearnDrawer } from "./LearnDrawer";

type TextReport = {
  normalized_text: string;
  language: { code: string; confidence: number; is_reliable: boolean; is_transliterated_or_mixed: boolean };
  length: { chars: number; words: number; tokens: number; max_tokens: number; will_truncate: boolean };
  pii_spans: Array<{ type: string; start: number; end: number; length: number }>;
  quality_flags: {
    too_short: boolean;
    too_long: boolean;
    contains_pii: boolean;
    possible_injection_phrase: boolean;
    plain_messages: string[];
  };
};

type TokenItem = {
  index: number;
  text: string;
  raw: string;
  id: number | null;
  start: number;
  end: number;
  is_special: boolean;
  is_continuation: boolean;
};

type TokenizerResult = {
  name: string;
  model: string;
  tokens: TokenItem[];
  token_count: number;
  content_token_count: number;
  special_token_count: number;
  char_count: number;
  chars_per_token: number;
  unknown_token_count: number;
  truncated: boolean;
};

type TokenResponse = {
  results: Record<string, TokenizerResult>;
  comparison: { fewest_tokens: string; highest_chars_per_token: string; note: string };
};

export function HowNexusReadsPanel({
  text,
  defaultOpen = false,
  onHighlightSpan,
}: {
  text: string;
  defaultOpen?: boolean;
  onHighlightSpan?: (span: { start: number; end: number } | null) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [activeTab, setActiveTab] = useState<"tokens" | "attention" | "learn">("tokens");

  // Section A: Text Health
  const [health, setHealth] = useState<TextReport | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  // Section B: Token view
  const [tokMode, setTokMode] = useState<"wordpiece" | "bpe" | "sentencepiece" | "compare">("compare");
  const [showIds, setShowIds] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const [tokData, setTokData] = useState<TokenResponse | null>(null);
  const [tokLoading, setTokLoading] = useState(false);
  const [tokError, setTokError] = useState<string | null>(null);
  const [selectedSpan, setSelectedSpan] = useState<{ start: number; end: number } | null>(null);
  const [showTokCallout, setShowTokCallout] = useState(false);

  // Section C: Attention view
  const [attnData, setAttnData] = useState<AttentionData | null>(null);
  const [attnLayer, setAttnLayer] = useState<number>(5);
  const [attnHead, setAttnHead] = useState<number | "mean">("mean");
  const [attnSessionId, setAttnSessionId] = useState<string | null>(null);
  const [attnLoading, setAttnLoading] = useState(false);
  const [attnError, setAttnError] = useState<string | null>(null);
  const lastAttnTextRef = useRef<string>("");

  // Debounced Text Health Check (600ms, only > 20 chars)
  useEffect(() => {
    if (text.trim().length <= 20) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.post<TextReport>("/ai/analyze/text-report", { text });
        if (!active) return;
        setHealth(res.data);
        setHealthError(null);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError && err.code === "AI_UNAVAILABLE") {
          setHealthError("AI analysis is currently offline. You can still submit your challenge normally.");
        }
      }
    }, 600);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [text]);

  const runTokens = async () => {
    if (!text.trim()) return;
    setTokLoading(true);
    setTokError(null);
    try {
      const res = await apiClient.post<TokenResponse>("/ai/analyze/tokens", { text, include_ids: true });
      setTokData(res.data);
    } catch (err) {
      setTokError(err instanceof ApiClientError ? err.message : "Failed to tokenize text.");
    } finally {
      setTokLoading(false);
    }
  };

  const runAttention = async (layerArg?: number | null, headArg?: number | "mean" | null) => {
    if (!text.trim()) return;
    setAttnLoading(true);
    setAttnError(null);
    const sameText = lastAttnTextRef.current === text;
    try {
      const res = await apiClient.post<AttentionData>("/ai/v1/ai/analyze/attention".replace("/ai/v1/ai/", "/ai/"), {
        text,
        layer: layerArg ?? null,
        head: headArg ?? null,
        max_tokens: 64,
        session_id: sameText ? attnSessionId : null,
      });
      lastAttnTextRef.current = text;
      setAttnSessionId(res.data.session_id);
      setAttnLayer(res.data.selected.layer);
      setAttnHead(res.data.selected.head);
      setAttnData(res.data);
    } catch (err) {
      setAttnError(err instanceof ApiClientError ? err.message : "Failed to compute attention.");
    } finally {
      setAttnLoading(false);
    }
  };

  useEffect(() => {
    if (!open || text.trim().length <= 20) return;
    let active = true;
    if (activeTab === "tokens") {
      apiClient
        .post<TokenResponse>("/ai/analyze/tokens", { text, include_ids: true })
        .then((res) => {
          if (active) {
            setTokData(res.data);
            setTokError(null);
          }
        })
        .catch((err) => {
          if (active) setTokError(err instanceof ApiClientError ? err.message : "Failed to tokenize text.");
        });
    } else if (activeTab === "attention") {
      apiClient
        .post<AttentionData>("/ai/analyze/attention", {
          text,
          layer: null,
          head: null,
          max_tokens: 64,
          session_id: lastAttnTextRef.current === text ? attnSessionId : null,
        })
        .then((res) => {
          if (!active) return;
          lastAttnTextRef.current = text;
          setAttnSessionId(res.data.session_id);
          setAttnLayer(res.data.selected.layer);
          setAttnHead(res.data.selected.head);
          setAttnData(res.data);
          setAttnError(null);
        })
        .catch((err) => {
          if (active) setAttnError(err instanceof ApiClientError ? err.message : "Failed to compute attention.");
        });
    }
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeTab]);

  const renderTokenChips = (result: TokenizerResult) => (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-white uppercase">{result.name} ({result.model})</span>
        <span className="text-slate-300 font-mono">
          {result.content_token_count} content + {result.special_token_count} special • {result.chars_per_token} chars/tok
        </span>
      </div>
      <div
        role="list"
        aria-label={`${result.name} tokens`}
        className="flex flex-wrap gap-1.5 p-3 rounded-xl bg-slate-950/60 border border-slate-700/50"
      >
        {result.tokens.map((tok) => {
          const badgeStyle = tok.is_special
            ? "bg-slate-800 text-slate-400 border-slate-600 border-dashed"
            : tok.is_continuation
            ? "bg-cyan-950/70 text-cyan-200 border-cyan-500/40 underline decoration-dotted"
            : "bg-indigo-950/70 text-indigo-100 border-indigo-500/40";
          const label = showRaw ? tok.raw : tok.text;
          return (
            <button
              key={tok.index}
              type="button"
              role="listitem"
              onClick={() => {
                const span = tok.end > tok.start ? { start: tok.start, end: tok.end } : null;
                setSelectedSpan(span);
                onHighlightSpan?.(span);
              }}
              title={`raw: ${tok.raw} | id: ${tok.id ?? "n/a"} | span: [${tok.start}, ${tok.end}]`}
              className={`px-2 py-0.5 rounded-md text-xs font-mono border ${badgeStyle} hover:ring-1 hover:ring-white/60`}
            >
              {tok.is_continuation && !showRaw ? "↳" : ""}
              {label || "␣"}
              {showIds && tok.id !== null ? <span className="ml-1 text-[10px] opacity-70">#{tok.id}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="glass-panel rounded-2xl border border-indigo-500/30 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-5 h-5 text-indigo-300" aria-hidden="true" />
          <div>
            <span className="font-semibold text-white text-sm sm:text-base">
              How NEXUS Reads Your Problem
            </span>
            <p className="text-xs text-slate-300">
              Live text health, tokenizer comparison, and transformer attention explorer
            </p>
          </div>
        </div>
        {open ? <ChevronUp className="w-5 h-5 text-slate-300" /> : <ChevronDown className="w-5 h-5 text-slate-300" />}
      </button>

      {/* Always-visible compact Text Health Check chips when text > 20 chars */}
      {text.trim().length > 20 && (
        <div className="px-5 pb-3 space-y-2 border-t border-slate-700/40 pt-3">
          {healthError ? (
            <p className="text-xs text-amber-300">{healthError}</p>
          ) : health ? (
            <>
              <div className="flex flex-wrap gap-2 items-center">
                <StatusBadge
                  label={`Lang: ${health.language.code} (${Math.round(health.language.confidence * 100)}%)${
                    health.language.is_reliable ? "" : " • low confidence"
                  }`}
                  variant={health.language.is_reliable ? "info" : "warning"}
                />
                <StatusBadge label={`${health.length.words} words`} variant="neutral" />
                <StatusBadge
                  label={`${health.length.tokens}/${health.length.max_tokens} tokens ${
                    health.length.will_truncate ? "(will truncate)" : "(fits)"
                  }`}
                  variant={health.length.will_truncate ? "warning" : "success"}
                />
              </div>
              {health.quality_flags.plain_messages.length > 0 && (
                <div className="space-y-1">
                  {health.quality_flags.plain_messages.map((msg, idx) => (
                    <p key={idx} className="text-xs text-amber-200 flex items-start gap-1.5">
                      {msg.includes("phone") || msg.includes("email") ? (
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <span>{msg}</span>
                    </p>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-slate-400">Checking text health...</p>
          )}
        </div>
      )}

      {open && (
        <div className="p-5 border-t border-slate-700/50 space-y-5">
          {/* Sub-tabs */}
          <div role="tablist" aria-label="AI inspection views" className="flex flex-wrap gap-2">
            {(
              [
                { id: "tokens", label: "Token View" },
                { id: "attention", label: "Attention Explorer" },
                { id: "learn", label: "Learn" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  activeTab === t.id
                    ? "bg-indigo-600 text-white"
                    : "border border-slate-600 text-slate-300 hover:bg-slate-800/60"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === "tokens" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {(["compare", "wordpiece", "bpe", "sentencepiece"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setTokMode(m)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize ${
                        tokMode === m ? "bg-cyan-600 text-white" : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={showIds} onChange={(e) => setShowIds(e.target.checked)} />
                    Show token IDs
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={showRaw} onChange={(e) => setShowRaw(e.target.checked)} />
                    Show raw tokens
                  </label>
                  <button
                    type="button"
                    onClick={runTokens}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-600 hover:bg-slate-800"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    Analyze
                  </button>
                </div>
              </div>

              {selectedSpan && (
                <div className="text-xs p-2.5 rounded-lg bg-slate-900/80 border border-cyan-500/40 text-slate-200">
                  Selected substring [{selectedSpan.start}..{selectedSpan.end}]:{" "}
                  <mark className="bg-cyan-500/30 text-white px-1 rounded">
                    {text.slice(selectedSpan.start, selectedSpan.end)}
                  </mark>
                </div>
              )}

              {tokLoading ? (
                <div className="h-28 rounded-xl bg-slate-800/40 animate-pulse" />
              ) : tokError ? (
                <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
                  {tokError}
                </div>
              ) : tokData ? (
                <div className="space-y-4">
                  {/* Bar chart comparison */}
                  <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-700/50 space-y-2">
                    <p className="text-xs text-indigo-200 font-medium">{tokData.comparison.note}</p>
                    <div className="space-y-1.5">
                      {Object.values(tokData.results).map((r) => {
                        const maxToks = Math.max(
                          ...Object.values(tokData.results).map((x) => x.content_token_count),
                          1
                        );
                        const pct = Math.round((r.content_token_count / maxToks) * 100);
                        return (
                          <div key={r.name} className="flex items-center gap-2 text-xs">
                            <span className="w-28 text-slate-300 capitalize">{r.name}</span>
                            <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                              <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="w-16 text-right font-mono text-slate-200">{r.content_token_count}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {tokMode === "compare"
                    ? Object.values(tokData.results).map((r) => <div key={r.name}>{renderTokenChips(r)}</div>)
                    : tokData.results[tokMode] && renderTokenChips(tokData.results[tokMode])}
                </div>
              ) : (
                <p className="text-xs text-slate-400">Enter text above and click Analyze to view token splits.</p>
              )}

              <div>
                <button
                  type="button"
                  onClick={() => setShowTokCallout((v) => !v)}
                  className="text-xs text-indigo-300 hover:underline inline-flex items-center gap-1"
                >
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  {showTokCallout ? "Hide tokenization guide" : "Why do words split into pieces?"}
                </button>
                {showTokCallout && (
                  <p className="mt-2 text-xs text-slate-300 p-3 rounded-xl bg-slate-900/60 border border-slate-700/50 leading-relaxed">
                    Tokenizers break text into sub-word units from a fixed vocabulary. Frequent English words stay whole, while rare technical terms or non-Latin scripts (like Hindi or Punjabi) split into more pieces—increasing token count and cost. WordPiece marks continuations with <code>##</code>, Byte-level BPE encodes UTF-8 bytes, and SentencePiece marks word starts with <code>▁</code>.
                  </p>
                )}
              </div>
            </div>
          )}

          {activeTab === "attention" && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => runAttention(attnLayer, attnHead)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-600 text-xs text-slate-200 hover:bg-slate-800"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Refresh Attention
                </button>
              </div>
              {attnLoading && !attnData ? (
                <div className="h-48 rounded-xl bg-slate-800/40 animate-pulse" />
              ) : attnError ? (
                <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
                  {attnError}
                </div>
              ) : attnData ? (
                <AttentionHeatmap
                  data={attnData}
                  layer={attnLayer}
                  head={attnHead}
                  onLayerChange={(l) => {
                    setAttnLayer(l);
                    runAttention(l, attnHead);
                  }}
                  onHeadChange={(h) => {
                    setAttnHead(h);
                    runAttention(attnLayer, h);
                  }}
                />
              ) : (
                <p className="text-xs text-slate-400">Enter text to inspect transformer attention.</p>
              )}
            </div>
          )}

          {activeTab === "learn" && <LearnDrawer />}
        </div>
      )}
    </div>
  );
}
