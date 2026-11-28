"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { LOCALE_META, MessageKey, SupportedUiLocale, translateMessage } from "@/lib/i18n";

type I18nCtx = {
  locale: SupportedUiLocale;
  setLocale: (loc: SupportedUiLocale) => void;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
};

const Ctx = createContext<I18nCtx>({
  locale: "en",
  setLocale: () => {},
  t: (k, p) => translateMessage("en", k, p),
});

function readInitialLocale(): SupportedUiLocale {
  if (typeof document === "undefined") return "en";
  const m = document.cookie.match(/(?:^|;\s*)nexus_locale=([^;]+)/);
  if (m && (m[1] === "en" || m[1] === "hi" || m[1] === "pa" || m[1] === "pseudo")) {
    return m[1];
  }
  return "en";
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<SupportedUiLocale>(readInitialLocale);

  useEffect(() => {
    document.documentElement.lang = locale === "pseudo" ? "en" : locale;
    document.documentElement.dir = LOCALE_META[locale].dir;
  }, [locale]);

  const setLocale = (loc: SupportedUiLocale) => {
    setLocaleState(loc);
    document.cookie = `nexus_locale=${loc}; path=/; max-age=31536000; SameSite=Lax`;
  };

  return (
    <Ctx.Provider value={{ locale, setLocale, t: (k, p) => translateMessage(locale, k, p) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useI18n() {
  return useContext(Ctx);
}
