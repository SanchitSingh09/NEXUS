"""Local semantic extraction engine using loaded BAAI/bge-small-en-v1.5 embeddings & taxonomy."""

from __future__ import annotations

import re
import time
from typing import Any

from app.models.loader import load_all_models
from app.models.registry import registry
from app.schemas.problem import ProblemStructure
from app.services.catalogue import catalogue, init_catalogue

_DOMAIN_STAKEHOLDERS: dict[str, list[str]] = {
    "clean-water-sanitation": ["Water Engineering Experts", "Public Health Organisations", "Environmental Researchers", "Rural Municipalities"],
    "healthcare-access": ["Public Health Researchers", "Medical Practitioners", "Community Health Workers", "HealthTech Engineers"],
    "sustainable-agriculture": ["Agronomy Researchers", "Agricultural Extension Officers", "Climate & Soil Scientists", "Farmer Cooperatives"],
    "climate-resilience": ["Climate Scientists", "Environmental Engineers", "Urban Planners", "Disaster Risk Agencies"],
    "education-equity": ["Education Researchers", "EdTech Engineers", "School Administrators", "Teacher Training Institutes"],
    "urban-mobility": ["Transport Planners", "Civil Engineers", "Municipal Transit Authorities", "GIS Specialists"],
    "waste-management": ["Environmental Engineers", "Municipal Sanitation Teams", "Circular Economy Experts", "Waste-Picker Cooperatives"],
    "renewable-energy": ["Power Systems Engineers", "Renewable Energy Researchers", "Rural Electrification Agencies", "Energy Policy Analysts"],
    "public-safety": ["Public Safety Researchers", "Civic Infrastructure Engineers", "Emergency Response Teams", "Community Organisations"],
    "financial-inclusion": ["Development Economists", "FinTech Specialists", "Microfinance Institutions", "Community Self-Help Groups"],
    "disaster-response": ["Disaster Management Authorities", "Logistics Engineers", "GIS & Remote Sensing Experts", "Humanitarian NGOs"],
    "digital-inclusion": ["HCI & Accessibility Researchers", "Telecom Engineers", "Digital Literacy Educators", "Local Language Technologists"],
}

_DOMAIN_SUBDOMAINS: dict[str, str] = {
    "clean-water-sanitation": "Water Quality & Rural Supply",
    "healthcare-access": "Primary Diagnostics & Telemedicine",
    "sustainable-agriculture": "Climate-Resilient Crop Management",
    "climate-resilience": "Adaptation & Risk Monitoring",
    "education-equity": "Adaptive & Inclusive Learning",
    "urban-mobility": "Sustainable Transit & Infrastructure",
    "waste-management": "Municipal Collection & Circular Recovery",
    "renewable-energy": "Decentralised Clean Energy Access",
    "public-safety": "Community Safety & Emergency Response",
    "financial-inclusion": "Accessible Credit & Financial Literacy",
    "disaster-response": "Early Warning & Relief Logistics",
    "digital-inclusion": "Connectivity & Digital Access",
}

_LOCATION_RE = re.compile(
    r"\b(?:in|across|near|around|for)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,2}|rural\s+communities|urban\s+neighbourhoods|rural\s+[a-z]+)\b"
)


def _derive_title(text: str, domain_slug: str) -> str:
    first_sent = re.split(r"[.!?]\s+", text.strip())[0].strip()
    words = [w for w in first_sent.split() if w]
    if 3 <= len(words) <= 9:
        return first_sent[:135].rstrip(".,;:")
    if len(words) > 9:
        trimmed = words[:9]
        stop_tail = {"and", "or", "the", "a", "an", "of", "in", "for", "with", "to", "across", "limited"}
        while len(trimmed) > 4 and trimmed[-1].lower().rstrip(".,;:") in stop_tail:
            trimmed.pop()
        return " ".join(trimmed).rstrip(".,;:")
    return f"{domain_slug.replace('-', ' ').title()} Field Challenge"


def _assess_urgency(text_lower: str) -> tuple[str, str]:
    critical_terms = ("fatal", "outbreak", "severe contamination", "toxic", "poisoning", "emergency", "life-threatening", "collapse")
    high_terms = ("contamination", "shortage", "disease", "limited access", "crop yield losses", "flooding", "unsafe", "lack of", "poor")
    low_terms = ("long-term", "exploratory", "future planning", "curriculum update")

    if any(t in text_lower for t in critical_terms):
        return "critical", "Severe immediate risk to health, safety, or essential livelihoods."
    if any(t in text_lower for t in high_terms):
        return "high", "Significant ongoing impact on affected communities requiring timely intervention."
    if any(t in text_lower for t in low_terms):
        return "low", "Important foundational improvement without immediate acute hazard."
    return "medium", "Substantial operational or social gap affecting community outcomes."


def _extract_geography(text: str) -> str | None:
    m = _LOCATION_RE.search(text)
    if m:
        loc = m.group(1).strip()
        if len(loc) >= 3:
            return loc[:80]
    if "rural" in text.lower():
        return "Rural communities"
    if "urban" in text.lower():
        return "Urban areas"
    return None


def extract_with_local_embeddings(text: str) -> dict[str, Any]:
    """Produce a schema-validated ProblemStructure using real BAAI/bge-small-en-v1.5 embeddings."""
    t0 = time.perf_counter()
    if not registry.loaded:
        load_all_models()
    init_catalogue()

    model = registry.embedding_model
    if model is None or catalogue.domain_embeddings is None or catalogue.sdg_embeddings is None or catalogue.skill_embeddings is None:
        raise RuntimeError("Local embedding model or taxonomy catalogue is not loaded.")

    tvec = model.encode([text], normalize_embeddings=True)[0]

    # 1. Domain ranking
    d_sims = tvec @ catalogue.domain_embeddings.T
    d_ranked = sorted(
        [(catalogue.domain_slugs[i], float(d_sims[i])) for i in range(len(catalogue.domain_slugs))],
        key=lambda x: x[1],
        reverse=True,
    )
    primary_domain = d_ranked[0][0]
    top_domain_score = d_ranked[0][1]
    secondary_domains = [slug for slug, sc in d_ranked[1:3] if sc >= top_domain_score - 0.08]

    # 2. SDG ranking (1 to 3 relevant SDGs)
    s_sims = tvec @ catalogue.sdg_embeddings.T
    s_ranked = sorted(
        [(catalogue.sdg_numbers[i], float(s_sims[i])) for i in range(len(catalogue.sdg_numbers))],
        key=lambda x: x[1],
        reverse=True,
    )
    sdg_tags = [num for num, sc in s_ranked[:3] if sc >= 0.25] or [s_ranked[0][0]]

    # 3. Skill ranking (top 5 canonical skills)
    k_sims = tvec @ catalogue.skill_embeddings.T
    k_ranked = sorted(
        [(catalogue.skills[i]["name"], float(k_sims[i])) for i in range(len(catalogue.skills))],
        key=lambda x: x[1],
        reverse=True,
    )
    required_skills = [name for name, _ in k_ranked[:5]]

    # 4. Urgency, title, geography, stakeholders
    urgency, urgency_reason = _assess_urgency(text.lower())
    title = _derive_title(text, primary_domain)
    geography = _extract_geography(text)
    stakeholders = _DOMAIN_STAKEHOLDERS.get(primary_domain, ["Academic Researchers", "Industry Experts", "Community Organisations"])
    subdomain = _DOMAIN_SUBDOMAINS.get(primary_domain, primary_domain.replace("-", " ").title())

    word_count = len(text.split())
    needs_clarification = word_count < 25
    clarification_questions = (
        [
            "Which specific district, municipality, or community is most affected?",
            "What baseline data or monitoring tools are currently available on site?",
        ]
        if needs_clarification
        else []
    )

    confidence = round(max(0.45, min(0.92, float(top_domain_score) + 0.15)), 3)

    parsed = ProblemStructure.model_validate(
        {
            "title_suggestion": title,
            "domain": primary_domain,
            "secondary_domains": secondary_domains,
            "subdomain": subdomain,
            "sdg_tags": sdg_tags,
            "required_skills": required_skills,
            "stakeholders": stakeholders,
            "affected_population": "Affected local communities" if geography else None,
            "geography": geography,
            "urgency": urgency,
            "urgency_reason": urgency_reason,
            "desired_outcome": f"Collaborative research and practical intervention for {subdomain.lower()}.",
            "needs_clarification": needs_clarification,
            "clarification_questions": clarification_questions,
            "is_in_scope": True,
            "out_of_scope_reason": None,
            "confidence": confidence,
        }
    )

    latency_ms = max(1, int((time.perf_counter() - t0) * 1000))
    return {
        "parsed": parsed,
        "repaired": False,
        "prompt_version": "local_semantic_v1",
        "model": f"local-semantic:{registry.embedding_model_name or 'BAAI/bge-small-en-v1.5'}",
        "prompt_tokens": word_count,
        "completion_tokens": 0,
        "latency_ms": latency_ms,
        "scratchpad_len": 0,
    }
