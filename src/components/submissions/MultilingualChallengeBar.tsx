"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Globe, Languages, Loader2, ShieldCheck } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { StatusBadge } from "@/components/ui/GlassPrimitives";
import {
  getLanguageDirection,
  PRIORITY_CHALLENGE_LANGUAGES,
  type TextDirection,
} from "@/lib/i18n/languages";

type MultilingualResult = {
  original_text: string;
  nfc_normalized_text: string;
  language_detection: {
    detected_language_code: string;
    detected_language_name: string;
    detection_method: string;
    detection_status: string;
    multiple_languages_present: boolean;
    detected_languages: string[];
    direction: TextDirection;
    uncertainty_note?: string | null;
  };
  language_mismatch_warning?: string | null;
  canonical_text?: string | null;
  canonical_language: string;
  display_translation?: string | null;
  target_display_language: string;
  translation_status: "completed" | "not_needed" | "pending" | "failed";
  preserved_terms: string[];
  uncertainty_notes: string[];
  provenance?: {
    source_fingerprint: string;
    original_language: string;
    target_language: string;
    translation_version: string;
    model_id: string;
    prompt_version: string;
    created_at: string;
  } | null;
};

export function MultilingualChallengeBar({
  description,
  submissionId,
  onDirectionChange,
}: {
  description: string;
  submissionId: string | null;
  onDirectionChange?: (dir: TextDirection) => void;
}) {
  const [expectedLang, setExpectedLang] = useState("auto");
  const [displayLang, setDisplayLang] = useState("en");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<MultilingualResult | null>(null);
  const [activeTab, setActiveTab] = useState<"original" | "canonical" | "display">("original");
  const [editableCanonical, setEditableCanonical] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  // Detect RTL locally on text/selection changes without costing AI tokens
  useEffect(() => {
    const dir = getLanguageDirection(expectedLang === "auto" ? result?.language_detection.detected_language_code : expectedLang, description);
    onDirectionChange?.(dir);
  }, [expectedLang, description, result, onDirectionChange]);

  // Invalidate stale translation when source description changes
  const isStale = Boolean(result && result.original_text !== description);

  const handleProcess = async () => {
    if (!description.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    setConfirmed(false);
    try {
      const res = await apiClient.post<MultilingualResult>("/ai/multilingual/process", {
        sourceText: description,
        expectedLanguage: expectedLang,
        targetDisplayLanguage: displayLang,
        canonicalLanguage: "en",
        submissionId,
      });
      setResult(res.data);
      setEditableCanonical(res.data.canonical_text || "");
      onDirectionChange?.(res.data.language_detection.direction);
      if (res.data.translation_status === "completed" && res.data.language_detection.detected_language_code !== "en") {
        setActiveTab("canonical");
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Multilingual processing unavailable. Your original-language description is preserved."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-3.5 rounded-xl bg-slate-900/55 border border-slate-700/60 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-violet-300" aria-hidden="true" />
          <span className="text-xs font-semibold text-white">Multilingual Support & Canonical Discovery</span>
          {result && !isStale && (
            <StatusBadge
              label={`${result.language_detection.detected_language_name} (${result.language_detection.detection_status})`}
              variant={result.translation_status === "pending" ? "warning" : "info"}
            />
          )}
          {isStale && <StatusBadge label="Outdated — source edited" variant="warning" />}
        </div>
        <span className="text-[11px] text-slate-400">Original text is always preserved</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
        <div>
          <label htmlFor="ml-input-lang" className="block text-[11px] text-slate-300 mb-1">
            Input Language (Optional)
          </label>
          <select
            id="ml-input-lang"
            value={expectedLang}
            onChange={(e) => setExpectedLang(e.target.value)}
            className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
          >
            <option value="auto">Automatic Detection</option>
            {PRIORITY_CHALLENGE_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name} ({l.nativeName})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ml-display-lang" className="block text-[11px] text-slate-300 mb-1">
            Preferred Display Language
          </label>
          <select
            id="ml-display-lang"
            value={displayLang}
            onChange={(e) => setDisplayLang(e.target.value)}
            className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
          >
            {PRIORITY_CHALLENGE_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name} ({l.nativeName})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={loading || description.trim().length < 10}
          onClick={() => void handleProcess()}
          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Languages className="w-3.5 h-3.5" />}
          {loading ? "Detecting & Normalising..." : "Detect & Prepare Translation"}
        </button>
      </div>

      <div className="flex items-start gap-2 text-[11px] text-slate-400">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          AI translations are assistive (not human-certified) and processed via Google Gemini when requested. Your
          original-language description remains intact.
        </span>
      </div>

      {errorMsg && (
        <div role="alert" className="text-xs text-rose-200 bg-rose-950/50 border border-rose-500/40 rounded-lg px-3 py-2">
          {errorMsg}
        </div>
      )}

      {result && !isStale && (
        <div className="space-y-2.5 pt-1">
          {result.language_mismatch_warning && (
            <div className="flex items-start gap-2 text-xs text-amber-200 bg-amber-950/50 border border-amber-500/40 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{result.language_mismatch_warning}</span>
            </div>
          )}

          {result.uncertainty_notes.length > 0 && (
            <div className="text-[11px] text-amber-200 bg-amber-950/30 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
              {result.uncertainty_notes.join(" ")}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("original")}
              className={`px-2.5 py-1 rounded text-[11px] ${
                activeTab === "original" ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-300"
              }`}
            >
              Original ({result.language_detection.detected_language_name})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("canonical")}
              className={`px-2.5 py-1 rounded text-[11px] ${
                activeTab === "canonical" ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-300"
              }`}
            >
              Canonical (English for Matching)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("display")}
              className={`px-2.5 py-1 rounded text-[11px] ${
                activeTab === "display" ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-300"
              }`}
            >
              Display ({displayLang.toUpperCase()})
            </button>
          </div>

          {activeTab === "original" && (
            <div
              dir={result.language_detection.direction}
              className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap"
            >
              {result.nfc_normalized_text}
            </div>
          )}

          {activeTab === "canonical" && (
            <div className="space-y-1.5">
              <textarea
                value={editableCanonical}
                onChange={(e) => setEditableCanonical(e.target.value)}
                rows={4}
                aria-label="Editable canonical English representation"
                className="w-full rounded-lg bg-slate-950/80 border border-indigo-500/40 p-2.5 text-xs text-slate-100"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>
                  {result.provenance
                    ? `Model: ${result.provenance.model_id} · v${result.provenance.translation_version}`
                    : "Pending AI canonicalization"}
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmed(true)}
                  className="px-2.5 py-1 rounded bg-emerald-700/80 hover:bg-emerald-600 text-white inline-flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3 h-3" /> {confirmed ? "Confirmed" : "Confirm Representation"}
                </button>
              </div>
            </div>
          )}

          {activeTab === "display" && (
            <div
              dir={getLanguageDirection(displayLang, result.display_translation || "")}
              className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap"
            >
              {result.display_translation || "Display translation pending."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
