import type { MessageKey } from "./index";

const DOMAIN_KEY_MAP: Record<string, MessageKey> = {
  "clean-water-sanitation": "domain.clean-water-sanitation",
  "sustainable-agriculture": "domain.sustainable-agriculture",
  "public-health": "domain.public-health",
  "renewable-energy": "domain.renewable-energy",
  "education-access": "domain.education-access",
  "urban-planning": "domain.urban-planning",
  "waste-management": "domain.waste-management",
  "digital-inclusion": "domain.digital-inclusion",
  "biodiversity-conservation": "domain.biodiversity-conservation",
  "food-security": "domain.food-security",
  "climate-adaptation": "domain.climate-adaptation",
  "gender-equality": "domain.gender-equality",
};

const URGENCY_KEY_MAP: Record<string, MessageKey> = {
  critical: "problems.urgency.critical",
  high: "problems.urgency.high",
  medium: "problems.urgency.medium",
  low: "problems.urgency.low",
};

export function localiseDomain(
  slug: string,
  fallback: string,
  t: (k: MessageKey, p?: Record<string, string | number>) => string
): string {
  const key = DOMAIN_KEY_MAP[slug];
  return key ? t(key) : fallback;
}

export function localiseUrgency(
  urgency: string,
  t: (k: MessageKey, p?: Record<string, string | number>) => string
): string {
  const key = URGENCY_KEY_MAP[urgency];
  return key ? t(key) : urgency;
}
