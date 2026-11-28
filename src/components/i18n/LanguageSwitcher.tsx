"use client";

import React from "react";
import { Globe } from "lucide-react";
import { LOCALE_META, SupportedUiLocale } from "@/lib/i18n";
import { useI18n } from "./I18nProvider";

export function LanguageSwitcher() {
  const { locale, setLocale } = useI18n();

  return (
    <div className="inline-flex items-center gap-1.5">
      <Globe className="w-4 h-4 text-slate-400" aria-hidden="true" />
      <select
        aria-label="Language"
        value={locale}
        onChange={(e) => setLocale(e.target.value as SupportedUiLocale)}
        className="rounded-lg bg-slate-900/90 border border-slate-700 px-2 py-1 text-xs text-slate-200"
      >
        {(["en", "hi", "pa"] as const).map((code) => (
          <option key={code} value={code}>
            {LOCALE_META[code].nameNative}
            {LOCALE_META[code].tier === "experimental" ? " (Experimental)" : ""}
          </option>
        ))}
      </select>
    </div>
  );
}
