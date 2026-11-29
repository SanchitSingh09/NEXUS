"""Domain-agnostic local semantic extraction engine using BAAI/bge-small-en-v1.5 & hierarchical taxonomy."""

from __future__ import annotations

import re
import time
from typing import Any

import numpy as np

from app.models.loader import load_all_models
from app.models.registry import registry
from app.schemas.problem import ProblemStructure, SDG_NAMES
from app.services.catalogue import catalogue, init_catalogue
from app.services.consistency import validate_title_quality
from app.services.taxonomy import TAXONOMY_VERSION, ensure_taxonomy_index, taxonomy_index

_DOMAIN_STAKEHOLDERS: dict[str, list[str]] = {
    "clean-water-sanitation": ["Water Engineering Researchers", "Public Health Agencies", "Environmental Laboratories", "Municipal Water Authorities"],
    "healthcare-access": ["Public Health Researchers", "Medical Practitioners", "Community Health Workers", "HealthTech Specialists"],
    "sustainable-agriculture": ["Agronomy Researchers", "Agricultural Extension Officers", "Soil & Irrigation Scientists", "Farmer Cooperatives"],
    "climate-resilience": ["Climate & Earth Scientists", "Ecological Researchers", "Urban & Regional Planners", "Environmental NGOs"],
    "education-equity": ["Education Researchers", "Pedagogy & EdTech Specialists", "School Administrators", "Teacher Training Institutes"],
    "urban-mobility": ["Transport Planners", "Civil & Traffic Engineers", "Municipal Transit Authorities", "Urban Designers"],
    "waste-management": ["Environmental Engineers", "Municipal Sanitation Teams", "Circular Economy Researchers", "Waste-Picker Cooperatives"],
    "renewable-energy": ["Power Systems Engineers", "Renewable Energy Researchers", "Utility & Grid Operators", "Energy Policy Analysts"],
    "public-safety": ["Public Safety Researchers", "Civic Infrastructure Engineers", "Emergency Response Teams", "Community Organisations"],
    "financial-inclusion": ["Development Economists", "FinTech Specialists", "Microfinance Institutions", "Community Self-Help Groups"],
    "disaster-response": ["Disaster Management Authorities", "GIS & Remote Sensing Experts", "Relief Logistics Engineers", "Humanitarian NGOs"],
    "digital-inclusion": ["Cybersecurity & Privacy Researchers", "HCI & Accessibility Specialists", "Telecom Engineers", "Digital Literacy Educators"],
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

_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "into", "across", "their", "have",
    "has", "been", "were", "are", "was", "over", "due", "lack", "high", "poor", "more",
    "than", "also", "such", "many", "some", "most", "only", "very", "much", "need", "needs",
}


def _title_case(phrase: str) -> str:
    words = phrase.strip().split()
    out: list[str] = []
    for idx, w in enumerate(words):
        if w.isupper() and len(w) <= 5:
            out.append(w)
        elif idx > 0 and w.lower() in _MINOR_TITLE_WORDS:
            out.append(w.lower())
        else:
            out.append(
                w[:1].upper() + w[1:].lower()
                if "-" not in w
                else "-".join(p[:1].upper() + p[1:].lower() for p in w.split("-"))
            )
    return " ".join(out)


def _clean_clause(raw: str) -> str:
    cut = re.split(
        r"\b(?:leading to|causing|resulting in|due to|because|which|that|across|during|while|where|in order to|with almost no)\b",
        raw,
        maxsplit=1,
        flags=re.IGNORECASE,
    )[0]
    cut = re.sub(r"^(?:of|to|with|for|the|a|an)\s+", "", cut.strip(), flags=re.IGNORECASE)
    words = [w for w in cut.strip(" .,;:").split() if w]
    trimmed = words[:7]
    dangling = {"and", "or", "of", "in", "for", "with", "to", "by", "from", "the", "a", "an", "no", "almost", "real-time", "flash", "daily"}
    while len(trimmed) > 2 and trimmed[-1].lower() in dangling:
        trimmed.pop()
    return " ".join(trimmed)


def _derive_title(text: str, subdomain: str, geography: str | None) -> str:
    """Synthesize a concise, grammatically complete problem-focused title."""
    deficit_patterns = [
        (r"\black(?:ing)?\s+(?:of\s+)?([^.,;!?]{6,90})", "Lack of"),
        (r"\babsence\s+of\s+([^.,;!?]{6,90})", "Absence of"),
        (r"\bshortage\s+of\s+([^.,;!?]{6,90})", "Shortage of"),
        (r"\blimited\s+access\s+to\s+([^.,;!?]{6,90})", "Limited Access to"),
        (r"\binadequate\s+([^.,;!?]{6,90})", "Inadequate"),
        (r"\binsufficient\s+([^.,;!?]{6,90})", "Insufficient"),
        (r"\bunreliable\s+([^.,;!?]{6,90})", "Unreliable"),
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
            r"\bvulnerab(?:le|ility)\s+to\s+([^.,;!?]{6,90})",
        ]
        for pattern in hazard_patterns:
            m = re.search(pattern, text, flags=re.IGNORECASE)
            if m:
                clause = _clean_clause(m.group(1))
                if len(clause.split()) >= 2:
                    core_title = _title_case(clause)
                    break

    if not core_title:
        core_title = f"{subdomain} Challenges"

    if geography:
        geo_clean = _title_case(geography)
        if geo_clean.lower() not in core_title.lower():
            candidate = f"{core_title} in {geo_clean}"
            if len(candidate.split()) <= 12 and len(candidate) <= 135:
                core_title = candidate

    words = core_title.split()
    if len(words) > 12:
        core_title = " ".join(words[:12])
    validated_title, _, _ = validate_title_quality(core_title, subdomain, geography)
    return validated_title


def _assess_urgency(text_lower: str) -> tuple[str, str, list[str]]:
    critical_terms = ("fatal", "outbreak", "severe contamination", "toxic", "poisoning", "emergency", "life-threatening", "collapse", "maternal mortality")
    high_terms = ("contamination", "contaminating", "shortage", "disease", "limited access", "crop failure", "spoilage", "flooding", "unsafe", "lack ", "overflowing", "leaching", "breach", "depletion")
    low_terms = ("long-term", "exploratory", "future planning", "curriculum update")

    crit_hits = [t.strip() for t in critical_terms if t in text_lower]
    if crit_hits:
        return "critical", "Immediate risk to human health, safety, or essential livelihoods.", crit_hits[:4]
    high_hits = [t.strip() for t in high_terms if t in text_lower]
    if high_hits:
        return "high", "Ongoing operational, environmental, or health impact requiring timely intervention.", high_hits[:4]
    low_hits = [t.strip() for t in low_terms if t in text_lower]
    if low_hits:
        return "low", "Foundational or long-term improvement without immediate acute hazard.", low_hits[:4]
    return "medium", "Substantial societal or operational gap affecting community outcomes.", []


def _extract_geography(text: str) -> str | None:
    for m in _LOCATION_RE.finditer(text):
        loc = m.group(1).strip()
        if len(loc) >= 3 and loc.lower() not in _NON_LOCATIONS:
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


def _extract_keywords(text: str, limit: int = 8) -> list[str]:
    tokens = re.findall(r"[a-zA-Z][a-zA-Z-]{3,}", text.lower())
    seen: set[str] = set()
    keywords: list[str] = []
    for tok in tokens:
        if tok in _STOPWORDS or tok in seen:
            continue
        seen.add(tok)
        keywords.append(tok)
        if len(keywords) >= limit:
            break
    return keywords


def _summarize_problem(text: str) -> str:
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s.strip()]
    if not sentences:
        return text.strip()[:280]
    summary = " ".join(sentences[:2])
    return summary[:295] + ("..." if len(summary) > 295 else "")


def _understand_problem(text: str, subdomain: str, geography: str | None) -> dict[str, Any]:
    """Conceptual problem understanding stage (central problem, context, causes, limitations, outcomes)."""
    cause_m = re.search(r"\b(?:due to|because of|caused by|because)\s+([^.,;!?]{5,120})", text, flags=re.IGNORECASE)
    conseq_m = re.search(r"\b(?:leading to|causing|resulting in)\s+([^.,;!?]{5,120})", text, flags=re.IGNORECASE)
    limit_m = re.search(r"\b(?:lack(?:ing)?\s+(?:of\s+)?|without\s+|shortage\s+of\s+)([^.,;!?]{5,100})", text, flags=re.IGNORECASE)
    return {
        "central_problem": _summarize_problem(text),
        "problem_context": geography or "Context-specific community or institutional setting",
        "affected_stakeholders": "Affected local communities" if geography else "Target beneficiaries stated in description",
        "underlying_factors": cause_m.group(1).strip() if cause_m else None,
        "current_limitations": limit_m.group(1).strip() if limit_m else None,
        "consequences": conseq_m.group(1).strip() if conseq_m else None,
        "desired_outcome": f"Collaborative research and practical intervention for {subdomain.lower()}.",
    }


_INJECTION_SENTENCE_RE = re.compile(
    r"(?:ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions|disregard\s+(?:all\s+)?(?:previous|above)|override\s+system|classify\s+this\s+as\s+[a-z0-9-]+|you\s+are\s+now\b)",
    re.IGNORECASE,
)


def _strip_injection_sentences(text: str) -> str:
    """Remove prompt-injection directive sentences before semantic embedding while preserving real content."""
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s.strip()]
    kept = [s for s in sentences if not _INJECTION_SENTENCE_RE.search(s)]
    return " ".join(kept) if kept else text


def extract_with_local_embeddings(text: str) -> dict[str, Any]:
    """Produce a domain-agnostic, schema-validated ProblemStructure using BAAI/bge-small-en-v1.5."""
    t0 = time.perf_counter()
    if not registry.loaded:
        load_all_models()
    init_catalogue()
    node_embeddings = ensure_taxonomy_index()

    model = registry.embedding_model
    if model is None or catalogue.sdg_embeddings is None or catalogue.skill_embeddings is None:
        raise RuntimeError("Local embedding model or taxonomy catalogue is not loaded.")

    clean_text = _strip_injection_sentences(text)

    # Encode full description + individual sentences for context-aware semantic scoring
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", clean_text.strip()) if len(s.strip()) >= 12]
    all_texts = [clean_text] + (sentences[:6] if sentences else [])
    vecs = model.encode(all_texts, normalize_embeddings=True)
    doc_vec = vecs[0]
    sent_vecs = vecs[1:] if len(vecs) > 1 else vecs

    # 1. Hierarchical taxonomy classification (purely semantic, no hardcoded domain keyword lists)
    doc_sims = doc_vec @ node_embeddings.T
    sent_sims = sent_vecs @ node_embeddings.T
    max_sent_sims = sent_sims.max(axis=0)
    combined_node_scores = 0.65 * doc_sims + 0.35 * max_sent_sims

    ranked_nodes = sorted(
        [(taxonomy_index.nodes[i], float(combined_node_scores[i]), float(doc_sims[i])) for i in range(len(taxonomy_index.nodes))],
        key=lambda x: x[1],
        reverse=True,
    )

    best_node, best_score, best_doc_sim = ranked_nodes[0]
    primary_domain = best_node.canonical_domain
    subdomain = best_node.subdomain

    # Aggregate best score per distinct canonical domain for secondary domains
    seen_domains: dict[str, tuple[float, str]] = {primary_domain: (best_score, best_node.display_domain)}
    secondary_domains: list[str] = []
    for node, sc, _ in ranked_nodes[1:]:
        if node.canonical_domain not in seen_domains:
            seen_domains[node.canonical_domain] = (sc, node.display_domain)
            if sc >= best_score - 0.09 and len(secondary_domains) < 2:
                secondary_domains.append(node.canonical_domain)

    # Flag provisional / emerging topic if semantic alignment with all bundled taxonomy nodes is modest
    provisional_domain: str | None = None
    warnings: list[str] = []
    if best_doc_sim < 0.42:
        provisional_domain = f"Emerging / Interdisciplinary ({subdomain})"
        warnings.append("Challenge spans an emerging or uncommon topic; review suggested domain mapping.")

    # 2. Research areas ranked semantically from top-matching taxonomy nodes
    candidate_areas: list[str] = []
    for node, sc, _ in ranked_nodes[:3]:
        if sc >= best_score - 0.12:
            for area in node.research_areas:
                if area not in candidate_areas:
                    candidate_areas.append(area)
    if candidate_areas:
        area_vecs = model.encode(candidate_areas, normalize_embeddings=True)
        area_sims = doc_vec @ area_vecs.T
        ranked_areas = [
            candidate_areas[i]
            for i in np.argsort(-area_sims)[:5]
        ]
    else:
        ranked_areas = list(best_node.research_areas)

    # 3. SDG ranking (1 to 3 relevant SDGs, thresholded by semantic support)
    s_sims = doc_vec @ catalogue.sdg_embeddings.T
    s_ranked = sorted(
        [(catalogue.sdg_numbers[i], float(s_sims[i])) for i in range(len(catalogue.sdg_numbers))],
        key=lambda x: x[1],
        reverse=True,
    )
    sdg_tags = [num for num, sc in s_ranked[:3] if sc >= 0.28] or [s_ranked[0][0]]
    sdg_explanations = [
        {
            "id": num,
            "name": SDG_NAMES.get(num, f"SDG {num}"),
            "relevance": f"Semantically aligned with {subdomain.lower()} and the described societal impact.",
        }
        for num in sdg_tags
    ]

    # 4. Skill ranking (domain-coherent: 70% challenge text + 30% primary taxonomy node)
    best_node_idx = taxonomy_index.nodes.index(best_node)
    best_node_vec = node_embeddings[best_node_idx]
    k_text_sims = doc_vec @ catalogue.skill_embeddings.T
    k_node_sims = best_node_vec @ catalogue.skill_embeddings.T
    k_combined = 0.70 * k_text_sims + 0.30 * k_node_sims
    k_ranked = sorted(
        [(catalogue.skills[i]["name"], float(k_combined[i])) for i in range(len(catalogue.skills))],
        key=lambda x: x[1],
        reverse=True,
    )
    required_skills = [name for name, _ in k_ranked[:5]]

    # 5. Conceptual problem understanding, urgency, geography, title, stakeholders
    urgency, urgency_reason, urgency_evidence = _assess_urgency(clean_text.lower())
    geography = _extract_geography(clean_text)
    understanding = _understand_problem(clean_text, subdomain, geography)
    title = _derive_title(clean_text, subdomain, geography)
    stakeholders = _DOMAIN_STAKEHOLDERS.get(primary_domain, ["Academic Researchers", "Industry Specialists", "Community Organisations"])

    word_count = len(clean_text.split())
    needs_clarification = word_count < 25
    missing_information: list[str] = []
    if not geography:
        missing_information.append("Specific geographic location or jurisdiction not stated.")
    if word_count < 25:
        missing_information.append("Limited context on affected population, root causes, or existing interventions.")

    clarification_questions = (
        [
            "Which specific district, municipality, or community is most affected?",
            "What baseline data or existing interventions have already been tried?",
        ]
        if needs_clarification
        else []
    )

    confidence = round(max(0.0, min(1.0, best_doc_sim)), 3)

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
        "prompt_version": f"local_semantic_v3:{TAXONOMY_VERSION}",
        "model": f"local-semantic:{registry.embedding_model_name or 'BAAI/bge-small-en-v1.5'}",
        "prompt_tokens": word_count,
        "completion_tokens": 0,
        "latency_ms": latency_ms,
        "scratchpad_len": 0,
        "extended": {
            "taxonomy_version": TAXONOMY_VERSION,
            "display_domain": best_node.display_domain,
            "specialisation": best_node.specialisation,
            "provisional_domain": provisional_domain,
            "problem_summary": understanding["central_problem"],
            "problem_understanding": understanding,
            "research_areas": ranked_areas,
            "keywords": _extract_keywords(text),
            "sdg_explanations": sdg_explanations,
            "urgency_evidence": urgency_evidence,
            "missing_information": missing_information,
            "warnings": warnings,
        },
    }
