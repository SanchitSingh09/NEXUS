"use client";

import React, { useState, useCallback, useRef } from "react";
import { Languages, Eye, EyeOff, AlertTriangle } from "lucide-react";
import { useI18n } from "@/components/i18n/I18nProvider";

interface TranslationToggleProps {
  originalText: string;
  targetLocale: "hi" | "pa";
  className?: string;
  /** compact = concise card inline translation; full = expanded block */
  variant?: "compact" | "full";
}

export function TranslationToggle({
  originalText,
  targetLocale,
  className = "",
  variant = "full",
}: TranslationToggleProps) {
  const { t } = useI18n();
  const [showTranslation, setShowTranslation] = useState(false);
  const [translated, setTranslated] = useState<string | null>(null);
  const [lowConfidence, setLowConfidence] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const requested = useRef(false);

  const fetchTranslation = useCallback(async () => {
    if (requested.current) return;
    requested.current = true;
    setLoading(true);
    setError(false);
    try {
      const res = await fetch("/api/v1/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [originalText],
          source_lang: "en",
          target_lang: targetLocale,
          purpose: "display",
        }),
      });
      if (!res.ok) throw new Error("translate failed");
      const json = await res.json();
      const item = json?.data?.items?.[0] ?? json?.items?.[0];
      setTranslated(item?.text ?? originalText);
      setLowConfidence(Boolean(item?.low_confidence || item?.fallback));
    } catch {
      setError(true);
      requested.current = false;
    } finally {
      setLoading(false);
    }
  }, [originalText, targetLocale]);

  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!showTranslation && !translated && !loading) {
      void fetchTranslation();
    }
    setShowTranslation((v) => !v);
  };

  return (
    <div className={`space-y-1.5 ${className}`}>
      {showTranslation && (
        <div className="rounded-lg bg-indigo-950/50 border border-indigo-500/25 px-3 py-2 text-xs">
          {loading && (
            <span className="text-slate-400 animate-pulse">
              {t("translation.showTranslation")}…
            </span>
          )}
          {error && (
            <span className="text-rose-300 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {t("translation.lowConfidence")}
            </span>
          )}
          {translated && !loading && !error && (
            <>
              <p lang={targetLocale} className="text-slate-200 leading-relaxed">
                {translated}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                <Languages className="w-3 h-3 shrink-0" aria-hidden="true" />
                {t("translation.machineLabel")}
                {lowConfidence ? ` • ${t("translation.lowConfidence")}` : ""}
              </p>
            </>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={toggle}
        className="inline-flex items-center gap-1.5 text-xs text-indigo-300 hover:text-indigo-100 transition-colors"
        aria-pressed={showTranslation}
      >
        {variant === "compact" ? (
          <Languages className="w-3 h-3" aria-hidden="true" />
        ) : showTranslation ? (
          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        {showTranslation ? t("translation.showOriginal") : t("translation.showTranslation")}
      </button>
    </div>
  );
}
