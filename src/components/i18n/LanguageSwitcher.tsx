"use client";

import React from "react";
import { Globe } from "lucide-react";
import { LOCALE_META, SupportedUiLocale } from "@/lib/i18n";
import { useI18n } from "./I18nProvider";

export function LanguageSwitcher() {
  const { locale, setLocale } = useI18n();

  return (
    <div className="relative inline-flex items-center shrink-0">
      <Globe
        className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute left-2.5"
        aria-hidden="true"
      />
      <select
        aria-label="Language"
        value={locale}
        onChange={(e) => setLocale(e.target.value as SupportedUiLocale)}
        className="h-9 rounded-lg bg-slate-900/90 border border-slate-700/80 pl-7 pr-2.5 text-xs font-medium text-slate-200 hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-colors cursor-pointer"
      >
        {(["en", "hi", "pa"] as const).map((code) => (
          <option key={code} value={code}>
            {LOCALE_META[code].nameNative}
            {LOCALE_META[code].tier === "experimental" ? " (Exp)" : ""}
          </option>
        ))}
      </select>
    </div>
  );
}
