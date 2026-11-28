import en from "./catalogues/en.json";
import hi from "./catalogues/hi.json";
import pa from "./catalogues/pa.json";
import pseudo from "./catalogues/pseudo.json";

export type SupportedUiLocale = "en" | "hi" | "pa" | "pseudo";
export type MessageKey = keyof typeof en;

export const LOCALE_META: Record<
  SupportedUiLocale,
  { nameNative: string; dir: "ltr" | "rtl"; tier: "supported" | "experimental" }
> = {
  en: { nameNative: "English", dir: "ltr", tier: "supported" },
  hi: { nameNative: "हिन्दी", dir: "ltr", tier: "experimental" },
  pa: { nameNative: "ਪੰਜਾਬੀ", dir: "ltr", tier: "experimental" },
  pseudo: { nameNative: "Pseudo (Test)", dir: "ltr", tier: "experimental" },
};

const CATALOGUES: Record<SupportedUiLocale, Record<string, string>> = {
  en,
  hi,
  pa,
  pseudo,
};

export function translateMessage(
  locale: SupportedUiLocale,
  key: MessageKey,
  params?: Record<string, string | number>
): string {
  const cat = CATALOGUES[locale] || CATALOGUES.en;
  let template = cat[key] ?? CATALOGUES.en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      template = template.replaceAll(`{${k}}`, String(v));
    }
  }
  return template;
}

export function negotiateLocale(acceptLanguageHeader: string | null): SupportedUiLocale {
  if (!acceptLanguageHeader) return "en";
  const parts = acceptLanguageHeader
    .split(",")
    .map((p) => {
      const [tag, qPart] = p.trim().split(";q=");
      return { tag: tag.toLowerCase().split("-")[0], q: qPart ? parseFloat(qPart) : 1.0 };
    })
    .sort((a, b) => b.q - a.q);

  for (const p of parts) {
    if (p.tag === "hi" || p.tag === "pa" || p.tag === "en") {
      return p.tag;
    }
  }
  return "en";
}

export function formatLocaleNumber(val: number, locale: SupportedUiLocale): string {
  const bcp = locale === "pseudo" ? "en" : locale;
  return new Intl.NumberFormat(bcp).format(val);
}

export function truncateGraphemes(text: string, maxGraphemes: number, locale = "en"): string {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter(locale, { granularity: "grapheme" });
    const parts = Array.from(seg.segment(text), (s) => s.segment);
    if (parts.length <= maxGraphemes) return text;
    return parts.slice(0, maxGraphemes).join("") + "…";
  }
  return text.length > maxGraphemes ? text.slice(0, maxGraphemes) + "…" : text;
}
