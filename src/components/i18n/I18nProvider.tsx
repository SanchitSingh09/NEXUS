"use client";

import React, { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react";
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

const LOCALE_EVENT = "nexus-locale-change";

function readLocaleCookie(): SupportedUiLocale {
  if (typeof document === "undefined") return "en";
  const m = document.cookie.match(/(?:^|;\s*)nexus_locale=([^;]+)/);
  if (m && (m[1] === "en" || m[1] === "hi" || m[1] === "pa" || m[1] === "pseudo")) {
    return m[1];
  }
  return "en";
}

function subscribeLocale(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(LOCALE_EVENT, callback);
  return () => window.removeEventListener(LOCALE_EVENT, callback);
}

function getServerLocale(): SupportedUiLocale {
  return "en";
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const locale = useSyncExternalStore(subscribeLocale, readLocaleCookie, getServerLocale);

  useEffect(() => {
    document.documentElement.lang = locale === "pseudo" ? "en" : locale;
    document.documentElement.dir = LOCALE_META[locale].dir;
  }, [locale]);

  const setLocale = useCallback((loc: SupportedUiLocale) => {
    document.cookie = `nexus_locale=${loc}; path=/; max-age=31536000; SameSite=Lax`;
    window.dispatchEvent(new Event(LOCALE_EVENT));
  }, []);

  return (
    <Ctx.Provider value={{ locale, setLocale, t: (k, p) => translateMessage(locale, k, p) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useI18n() {
  return useContext(Ctx);
}
