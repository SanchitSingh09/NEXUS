"""Local semantic extraction engine using loaded BAAI/bge-small-en-v1.5 embeddings & taxonomy."""

from __future__ import annotations

import re
import time
from typing import Any

import numpy as np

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

_DOMAIN_RESEARCH_AREAS: dict[str, list[str]] = {
    "clean-water-sanitation": [
        "Groundwater Quality Monitoring & Contamination",
        "Industrial Effluent & Wastewater Treatment",
        "Rural Drinking Water Supply & Distribution",
        "Low-Cost Water Filtration & Sanitation",
    ],
    "healthcare-access": [
        "Maternal & Child Health Delivery",
        "Primary Healthcare & Cold-Chain Logistics",
        "Rural Diagnostics & Telemedicine",
        "Community Health Workforce & Immunisation",
    ],
    "sustainable-agriculture": [
        "Climate-Resilient Crop & Soil Management",
        "Post-Harvest Storage & Solar Drying",
        "Smallholder Irrigation & Water Efficiency",
        "Agricultural Pest & Yield Protection",
    ],
    "climate-resilience": [
        "Urban Flood & Heatwave Adaptation",
        "Watershed & Ecosystem Restoration",
        "Climate Risk Modelling & Early Adaptation",
    ],
    "education-equity": [
        "Vernacular & Offline STEM Learning",
        "School Retention & Foundational Literacy",
        "Teacher Training & Adaptive EdTech",
    ],
    "urban-mobility": [
        "Last-Mile Public Transit & Paratransit",
        "Pedestrian Safety & Non-Motorised Transport",
        "Urban Traffic & Commuter Accessibility",
    ],
    "waste-management": [
        "Municipal Solid Waste Segregation & Recovery",
        "Landfill Methane & Leachate Mitigation",
        "Circular Economy & Informal Waste Integration",
    ],
    "renewable-energy": [
        "Decentralised Solar Mini-Grids & Storage",
        "Clean Cooking & Rural Electrification",
        "Grid Reliability & Renewable Integration",
    ],
    "public-safety": [
        "Transit & Street Lighting Safety",
        "Community Emergency Response Systems",
        "Urban Hazard & Crime Prevention",
    ],
    "financial-inclusion": [
        "Smallholder Credit & Crop Insurance",
        "Digital Payments & Rural Microfinance",
        "Household Financial Literacy & Resilience",
    ],
    "disaster-response": [
        "Multi-Hazard Early Warning Systems",
        "Emergency Relief & Shelter Logistics",
        "Post-Disaster Damage Assessment",
    ],
    "digital-inclusion": [
        "Offline & Low-Bandwidth Connectivity",
        "Local-Language & Voice-First Interfaces",
        "Rural Digital Literacy & Assistive Tech",
    ],
}

_DOMAIN_LEXICAL_ANCHORS: dict[str, tuple[str, ...]] = {
    "clean-water-sanitation": ("groundwater", "drinking water", "effluent", "wastewater", "fluoride", "arsenic", "sanitation", "river", "handpump", "water quality"),
    "healthcare-access": ("maternal", "midwives", "immunisation", "primary health", "clinic", "hospital", "patient", "telemedicine", "diagnostics", "vaccine"),
    "sustainable-agriculture": ("farmer", "paddy", "crop", "soil", "harvest", "post-harvest", "irrigation", "monsoon", "seed", "grain"),
    "climate-resilience": ("climate", "heat island", "sea level", "drought", "ecosystem", "mangrove", "carbon"),
    "education-equity": ("student", "school", "stem", "curriculum", "teacher", "literacy", "classroom", "dropout", "vernacular"),
    "urban-mobility": ("commuter", "bus", "transit", "pedestrian", "traffic", "metro", "paratransit", "e-rickshaw"),
    "waste-management": ("solid waste", "landfill", "garbage", "plastic", "compost", "methane", "leaching", "waste picker", "unsegregated"),
    "renewable-energy": ("solar", "mini-grid", "electrification", "battery storage", "wind", "kilowatt", "outage"),
    "public-safety": ("crime", "harassment", "street light", "emergency response", "policing", "road safety"),
    "financial-inclusion": ("microfinance", "credit", "loan", "insurance", "mobile money", "banking"),
    "disaster-response": ("cyclone", "landslide", "earthquake", "relief camp", "early warning", "evacuation"),
    "digital-inclusion": ("broadband", "internet", "digital literacy", "assistive", "smartphone", "offline app"),
}

_NON_LOCATIONS = {
    "english", "hindi", "tamil", "telugu", "odia", "punjabi", "bengali", "marathi",
    "stem", "covid", "wash", "ai", "iot", "gis", "sdg", "sdgs", "january", "february",
    "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
}

_LOCATION_RE = re.compile(
    r"\b(?:in|across|near|around)\s+(?:(?:northern|southern|eastern|western|central|rural|tribal|peri-urban)\s+)?([A-Z][a-zA-Z-]+(?:\s+[A-Z][a-zA-Z-]+){0,2})"
)

_MINOR_TITLE_WORDS = {"a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "of", "on", "or", "the", "to", "with"}


def _title_case(phrase: str) -> str:
    words = phrase.strip().split()
    out: list[str] = []
    for idx, w in enumerate(words):
        if w.isupper() and len(w) <= 5:
            out.append(w)
        elif idx > 0 and w.lower() in _MINOR_TITLE_WORDS:
            out.append(w.lower())
        else:
            out.append(w[:1].upper() + w[1:].lower() if "-" not in w else "-".join(p[:1].upper() + p[1:].lower() for p in w.split("-")))
    return " ".join(out)


def _clean_clause(raw: str) -> str:
    # Trim subordinate cause/effect tails
    cut = re.split(
        r"\b(?:leading to|causing|resulting in|due to|because|which|that|across|during|while)\b",
        raw,
        maxsplit=1,
        flags=re.IGNORECASE,
    )[0]
    cut = re.sub(r"^(?:of|to|with|for|the|a|an)\s+", "", cut.strip(), flags=re.IGNORECASE)
    words = [w for w in cut.strip(" .,;:").split() if w]
    return " ".join(words[:7])


def _derive_title(text: str, research_area: str, geography: str | None) -> str:
    """Synthesize a concise, problem-focused title rather than repeating the opening sentence."""
    deficit_patterns = [
        (r"\black(?:ing)?\s+(?:of\s+)?([^.,;!?]{6,90})", "Lack of"),
        (r"\babsence\s+of\s+([^.,;!?]{6,90})", "Absence of"),
        (r"\bshortage\s+of\s+([^.,;!?]{6,90})", "Shortage of"),
        (r"\blimited\s+access\s+to\s+([^.,;!?]{6,90})", "Limited Access to"),
        (r"\binadequate\s+([^.,;!?]{6,90})", "Inadequate"),
        (r"\binsufficient\s+([^.,;!?]{6,90})", "Insufficient"),
        (r"\bstruggle\s+with\s+([^.,;!?]{6,90})", "Challenges in"),
    ]
    core_title: str | None = None
    for pattern, prefix in deficit_patterns:
        m = re.search(pattern, text, flags=re.IGNORECASE)
        if m:
            clause = _clean_clause(m.group(1))
            if len(clause.split()) >= 2:
                core_title = f"{prefix} {_title_case(clause)}"
                break

    if not core_title:
        hazard_patterns = [
            r"\b(?:discharge|dumping)\s+(?:of\s+)?([^.,;!?]{6,90})",
            r"\bcontaminat(?:ing|ion\s+of)\s+([^.,;!?]{6,90})",
            r"\bgenerate\s+(?:over\s+\d+\s+\w+\s+of\s+)?([^.,;!?]{6,90})",
            r"\bface\s+([^.,;!?]{6,90})",
            r"\bsuffer(?:ing)?\s+from\s+([^.,;!?]{6,90})",
        ]
        for pattern in hazard_patterns:
            m = re.search(pattern, text, flags=re.IGNORECASE)
            if m:
                clause = _clean_clause(m.group(1))
                if len(clause.split()) >= 2:
                    core_title = _title_case(clause)
                    break

    if not core_title:
        core_title = research_area

    if geography:
        geo_clean = _title_case(geography)
        if geo_clean.lower() not in core_title.lower():
            candidate = f"{core_title} in {geo_clean}"
            if len(candidate.split()) <= 12 and len(candidate) <= 135:
                core_title = candidate

    words = core_title.split()
    if len(words) > 12:
        core_title = " ".join(words[:12])
    return core_title[:135].rstrip(".,;:")


def _assess_urgency(text_lower: str) -> tuple[str, str]:
    critical_terms = ("fatal", "outbreak", "severe contamination", "toxic", "poisoning", "emergency", "life-threatening", "collapse", "maternal mortality")
    high_terms = ("contamination", "contaminating", "shortage", "disease", "limited access", "crop failure", "spoilage", "flooding", "unsafe", "lack ", "overflowing", "leaching")
    low_terms = ("long-term", "exploratory", "future planning", "curriculum update")

    if any(t in text_lower for t in critical_terms):
        return "critical", "Severe immediate risk to health, safety, or essential livelihoods."
    if any(t in text_lower for t in high_terms):
        return "high", "Significant ongoing impact on affected communities requiring timely intervention."
    if any(t in text_lower for t in low_terms):
        return "low", "Important foundational improvement without immediate acute hazard."
    return "medium", "Substantial operational or social gap affecting community outcomes."


def _extract_geography(text: str) -> str | None:
    for m in _LOCATION_RE.finditer(text):
        loc = m.group(1).strip()
        if len(loc) >= 3 and loc.lower() not in _NON_LOCATIONS:
            # Include regional modifier if directly preceded by northern/southern/etc.
            full = m.group(0)
            mod_match = re.search(r"\b(northern|southern|eastern|western|central)\s+" + re.escape(loc), full, re.IGNORECASE)
            if mod_match:
                return f"{mod_match.group(1).capitalize()} {loc}"[:80]
            return loc[:80]
    if "rural" in text.lower():
        return "Rural communities"
    if "peri-urban" in text.lower():
        return "Peri-urban areas"
    if "urban" in text.lower():
        return "Urban areas"
    return None


def _select_research_area(tvec: np.ndarray, primary_domain: str) -> str:
    candidates = _DOMAIN_RESEARCH_AREAS.get(primary_domain, [])
    if not candidates or registry.embedding_model is None:
        return primary_domain.replace("-", " ").title()
    c_vecs = registry.embedding_model.encode(candidates, normalize_embeddings=True)
    sims = tvec @ c_vecs.T
    best_idx = int(np.argmax(sims))
    return candidates[best_idx]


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
    text_lower = text.lower()

    # 1. Domain ranking (embedding similarity + light explicit domain anchor disambiguation)
    d_sims = tvec @ catalogue.domain_embeddings.T
    domain_scores: list[tuple[str, float, float]] = []
    for i, slug in enumerate(catalogue.domain_slugs):
        raw_sim = float(d_sims[i])
        anchors = _DOMAIN_LEXICAL_ANCHORS.get(slug, ())
        hits = sum(1 for a in anchors if a in text_lower)
        boosted = raw_sim + min(0.12, hits * 0.035)
        domain_scores.append((slug, boosted, raw_sim))

    d_ranked = sorted(domain_scores, key=lambda x: x[1], reverse=True)
    primary_domain = d_ranked[0][0]
    top_boosted = d_ranked[0][1]
    raw_top_sim = d_ranked[0][2]
    secondary_domains = [slug for slug, sc, _ in d_ranked[1:3] if sc >= top_boosted - 0.10]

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

    # 4. Research area (subdomain), urgency, geography, title, stakeholders
    subdomain = _select_research_area(tvec, primary_domain)
    urgency, urgency_reason = _assess_urgency(text_lower)
    geography = _extract_geography(text)
    title = _derive_title(text, subdomain, geography)
    stakeholders = _DOMAIN_STAKEHOLDERS.get(primary_domain, ["Academic Researchers", "Industry Experts", "Community Organisations"])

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

    # Calibrated raw cosine similarity (no arbitrary +0.15 inflation or 92% cap)
    confidence = round(max(0.0, min(1.0, raw_top_sim)), 3)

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
        "prompt_version": "local_semantic_v2",
        "model": f"local-semantic:{registry.embedding_model_name or 'BAAI/bge-small-en-v1.5'}",
        "prompt_tokens": word_count,
        "completion_tokens": 0,
        "latency_ms": latency_ms,
        "scratchpad_len": 0,
    }
