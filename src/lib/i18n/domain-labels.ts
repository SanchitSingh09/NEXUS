import type { MessageKey } from "./index";

const DOMAIN_KEY_MAP: Record<string, MessageKey> = {
  "clean-water-sanitation": "domain.clean-water-sanitation",
  "climate-resilience": "domain.climate-resilience",
  "digital-inclusion": "domain.digital-inclusion",
  "disaster-response": "domain.disaster-response",
  "education-equity": "domain.education-equity",
  "financial-inclusion": "domain.financial-inclusion",
  "healthcare-access": "domain.healthcare-access",
  "public-safety": "domain.public-safety",
  "renewable-energy": "domain.renewable-energy",
  "sustainable-agriculture": "domain.sustainable-agriculture",
  "urban-mobility": "domain.urban-mobility",
  "waste-management": "domain.waste-management",
};

const DOMAIN_DESC_KEY_MAP: Record<string, MessageKey> = {
  "clean-water-sanitation": "domainDesc.clean-water-sanitation",
  "climate-resilience": "domainDesc.climate-resilience",
  "digital-inclusion": "domainDesc.digital-inclusion",
  "disaster-response": "domainDesc.disaster-response",
  "education-equity": "domainDesc.education-equity",
  "financial-inclusion": "domainDesc.financial-inclusion",
  "healthcare-access": "domainDesc.healthcare-access",
  "public-safety": "domainDesc.public-safety",
  "renewable-energy": "domainDesc.renewable-energy",
  "sustainable-agriculture": "domainDesc.sustainable-agriculture",
  "urban-mobility": "domainDesc.urban-mobility",
  "waste-management": "domainDesc.waste-management",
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

export function localiseDomainDescription(
  slug: string,
  fallback: string,
  t: (k: MessageKey, p?: Record<string, string | number>) => string
): string {
  const key = DOMAIN_DESC_KEY_MAP[slug];
  return key ? t(key) : fallback;
}

export function localiseUrgency(
  urgency: string,
  t: (k: MessageKey, p?: Record<string, string | number>) => string
): string {
  const key = URGENCY_KEY_MAP[urgency];
  return key ? t(key) : urgency;
}
