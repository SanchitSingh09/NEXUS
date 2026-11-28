import hashlib
import json
from dataclasses import dataclass, field
from typing import Any

from app.core.logging import get_logger
from app.core.text import detect_pii, normalize_text

logger = get_logger("retrieval.documents")

DOMAIN_KEYWORD_HINTS: dict[str, list[str]] = {
    "healthcare-access": ["health", "clinic", "maternal", "vaccine", "tb", "tuberculosis", "hospital", "medical", "anaemia"],
    "clean-water-sanitation": ["water", "fluoride", "arsenic", "aquifer", "wash", "sanitation", "wastewater", "piped", "handpump"],
    "sustainable-agriculture": ["agriculture", "farm", "crop", "soil", "irrigation", "tomato", "millet", "post-harvest", "agronomy"],
    "climate-resilience": ["climate", "flood", "wetland", "heat", "carbon", "mangrove", "air quality", "resilience"],
    "education-equity": ["education", "school", "literacy", "stem", "teacher", "edtech", "early childhood"],
    "urban-mobility": ["transit", "bus", "mobility", "transport", "pedestrian", "paratransit", "e-rickshaw"],
    "waste-management": ["waste", "plastic", "compost", "e-waste", "recycl", "circular", "biomedical"],
    "renewable-energy": ["solar", "mini-grid", "microgrid", "battery", "energy", "wind", "biogas", "hydro"],
    "public-safety": ["safety", "lighting", "harassment", "crime", "emergency", "procurement"],
    "financial-inclusion": ["microfinance", "credit", "insurance", "mobile money", "savings", "remittance"],
    "disaster-response": ["disaster", "cyclone", "landslide", "early warning", "evacuation", "relief", "seismic"],
    "digital-inclusion": ["digital", "broadband", "mesh", "voice", "assistive", "accessibility", "nlp"],
}


def mask_pii_in_text(text: str) -> tuple[str, int]:
    spans = detect_pii(text)
    if not spans:
        return text, 0
    out = []
    cursor = 0
    for sp in spans:
        out.append(text[cursor : sp.start])
        out.append(f"[{sp.type.upper()}_REDACTED]")
        cursor = sp.end
    out.append(text[cursor:])
    return "".join(out), len(spans)


def infer_domains(text: str, explicit_domain: str | None = None) -> list[str]:
    found: list[str] = []
    if explicit_domain:
        found.append(explicit_domain)
    low = text.lower()
    for slug, kws in DOMAIN_KEYWORD_HINTS.items():
        if slug not in found and any(kw in low for kw in kws):
            found.append(slug)
    return found[:3] or ["public-safety"]


@dataclass
class SourceDocument:
    doc_id: str
    entity_type: str  # profile | publication | project | problem
    entity_id: str
    source_type: str  # bio | publication | project | problem
    text: str
    metadata: dict[str, Any] = field(default_factory=dict)
    content_hash: str = ""

    def __post_init__(self) -> None:
        if not self.content_hash:
            payload = json.dumps({"text": self.text, "metadata": self.metadata}, sort_keys=True, ensure_ascii=False)
            self.content_hash = hashlib.sha256(payload.encode("utf-8")).hexdigest()


def build_profile_bio_document(row: dict[str, Any]) -> SourceDocument:
    """Build a name-free profile bio document (excludes names, emails, phones)."""
    profile_id = str(row["id"])
    profile_type = str(row["profile_type"])
    parts: list[str] = []

    if profile_type == "researcher":
        if row.get("title"):
            parts.append(str(row["title"]))
        if row.get("department"):
            parts.append(f"Department: {row['department']}")
        if row.get("research_areas"):
            parts.append(f"Research areas: {', '.join(row['research_areas'])}")
    else:
        if row.get("job_title"):
            parts.append(str(row["job_title"]))
        if row.get("industry_sector"):
            parts.append(f"Sector: {row['industry_sector']}")
        if row.get("engagement_types"):
            parts.append(f"Engagement types: {', '.join(row['engagement_types'])}")

    if row.get("skills"):
        parts.append(f"Skills: {', '.join(row['skills'])}")
    if row.get("bio"):
        parts.append(str(row["bio"]))

    raw_text = ". ".join(p.strip().rstrip(".") for p in parts if p and str(p).strip()) + "."
    norm = normalize_text(raw_text).normalized
    masked, pii_count = mask_pii_in_text(norm)
    if pii_count > 0:
        logger.info("profile_bio_pii_masked", profile_id=profile_id, pii_count=pii_count)

    region = ", ".join(x for x in [row.get("city"), row.get("country")] if x) or None
    domains = infer_domains(masked)

    return SourceDocument(
        doc_id=f"profile:{profile_id}",
        entity_type="profile",
        entity_id=profile_id,
        source_type="bio",
        text=masked,
        metadata={
            "profile_id": profile_id,
            "profile_type": profile_type,
            "domains": domains,
            "domain": domains[0],
            "sdg_tags": [],
            "institution_id": str(row["institution_id"]) if row.get("institution_id") else None,
            "country": row.get("country"),
            "region": region,
            "availability": row.get("availability", "open"),
            "languages": row.get("languages") or [],
            "year": None,
            "source_type": "bio",
        },
    )


def build_publication_document(row: dict[str, Any]) -> SourceDocument:
    pub_id = str(row["id"])
    parts = [str(row["title"]), str(row["abstract"])]
    if row.get("keywords"):
        parts.append(f"Keywords: {', '.join(row['keywords'])}")
    if row.get("venue"):
        parts.append(f"Venue: {row['venue']}")

    norm = normalize_text(". ".join(parts)).normalized
    masked, _ = mask_pii_in_text(norm)
    domains = infer_domains(masked)
    region = ", ".join(x for x in [row.get("city"), row.get("country")] if x) or None

    return SourceDocument(
        doc_id=f"publication:{pub_id}",
        entity_type="publication",
        entity_id=pub_id,
        source_type="publication",
        text=masked,
        metadata={
            "profile_id": str(row["researcher_profile_id"]),
            "profile_type": "researcher",
            "title": str(row["title"]),
            "domains": domains,
            "domain": domains[0],
            "sdg_tags": [],
            "institution_id": str(row["institution_id"]) if row.get("institution_id") else None,
            "country": row.get("country"),
            "region": region,
            "availability": row.get("availability", "open"),
            "languages": row.get("languages") or [],
            "year": int(row["year"]) if row.get("year") else None,
            "venue": row.get("venue"),
            "source_type": "publication",
        },
    )


def build_project_document(row: dict[str, Any]) -> SourceDocument:
    proj_id = str(row["id"])
    parts = [str(row["title"]), str(row["summary"])]
    if row.get("outcome"):
        parts.append(f"Outcome: {row['outcome']}")

    norm = normalize_text(". ".join(parts)).normalized
    masked, _ = mask_pii_in_text(norm)
    domains = infer_domains(masked, explicit_domain=row.get("domain"))
    region = ", ".join(x for x in [row.get("city"), row.get("country")] if x) or None

    return SourceDocument(
        doc_id=f"project:{proj_id}",
        entity_type="project",
        entity_id=proj_id,
        source_type="project",
        text=masked,
        metadata={
            "profile_id": str(row["owner_profile_id"]),
            "profile_type": str(row["owner_type"]),
            "title": str(row["title"]),
            "domains": domains,
            "domain": domains[0],
            "sdg_tags": [],
            "institution_id": str(row["institution_id"]) if row.get("institution_id") else None,
            "country": row.get("country"),
            "region": region,
            "availability": row.get("availability", "open"),
            "languages": row.get("languages") or [],
            "year": int(row["year"]) if row.get("year") else None,
            "status": row.get("status"),
            "source_type": "project",
        },
    )


def build_problem_document(row: dict[str, Any]) -> SourceDocument:
    prob_id = str(row["id"])
    parts = [str(row["title"]), str(row["description"])]
    if row.get("subdomain"):
        parts.append(f"Subdomain: {row['subdomain']}")
    if row.get("geography"):
        parts.append(f"Geography: {row['geography']}")
    if row.get("stakeholders"):
        parts.append(f"Stakeholders: {', '.join(row['stakeholders'])}")

    norm = normalize_text(". ".join(parts)).normalized
    masked, _ = mask_pii_in_text(norm)
    domains = infer_domains(masked, explicit_domain=row.get("domain_slug"))

    return SourceDocument(
        doc_id=f"problem:{prob_id}",
        entity_type="problem",
        entity_id=prob_id,
        source_type="problem",
        text=masked,
        metadata={
            "profile_id": None,
            "profile_type": None,
            "title": str(row["title"]),
            "domains": domains,
            "domain": domains[0],
            "sdg_tags": row.get("sdg_tags") or [],
            "institution_id": None,
            "country": None,
            "region": row.get("geography"),
            "availability": None,
            "year": None,
            "source_type": "problem",
        },
    )
