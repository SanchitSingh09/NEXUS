"""Versioned, extensible hierarchical domain taxonomy and semantic index."""

from __future__ import annotations

from dataclasses import dataclass, field
import numpy as np

from app.models.registry import registry

TAXONOMY_VERSION = "2.0.0"


@dataclass(frozen=True)
class TaxonomyNode:
    canonical_domain: str
    display_domain: str
    subdomain: str
    specialisation: str
    research_areas: tuple[str, ...]
    description: str


# Hierarchical taxonomy spanning diverse & interdisciplinary societal domains.
# Canonical domains map to the indexed DB enum, while display_domain / subdomain /
# specialisation / research_areas capture granular and emerging fields.
TAXONOMY_NODES: tuple[TaxonomyNode, ...] = (
    # Agriculture & Food Systems
    TaxonomyNode(
        canonical_domain="sustainable-agriculture",
        display_domain="Agriculture & Food Systems",
        subdomain="Precision Agriculture",
        specialisation="Smart Irrigation & Soil Moisture Monitoring",
        research_areas=("Precision Agriculture", "Soil Moisture Monitoring", "Irrigation Optimisation", "Agricultural IoT", "Crop Stress Detection"),
        description="Precision agriculture, soil health monitoring, crop productivity, yield optimisation, sustainable irrigation, and smart farming sensors.",
    ),
    TaxonomyNode(
        canonical_domain="sustainable-agriculture",
        display_domain="Agriculture & Food Systems",
        subdomain="Post-Harvest & Food Supply Chains",
        specialisation="Solar Drying & Cold Storage Logistics",
        research_areas=("Post-Harvest Management", "Agricultural Cold Chain", "Grain Storage Engineering", "Food Loss Reduction"),
        description="Smallholder harvest spoilage, solar crop drying, cold-chain storage, agricultural supply chains, and food security.",
    ),
    TaxonomyNode(
        canonical_domain="sustainable-agriculture",
        display_domain="Agriculture & Food Systems",
        subdomain="Climate-Resilient Farming",
        specialisation="Soil Salinity & Drought-Tolerant Agronomy",
        research_areas=("Climate-Smart Agriculture", "Soil Salinisation Mitigation", "Drought-Tolerant Crops", "Agroforestry Systems"),
        description="Monsoon variability, soil salinisation, livestock resilience, smallholder seed systems, and climate-resilient agronomy.",
    ),
    # Water & Environmental Resources
    TaxonomyNode(
        canonical_domain="clean-water-sanitation",
        display_domain="Water & Environmental Resources",
        subdomain="Groundwater Quality & Monitoring",
        specialisation="Contaminant Detection & Aquifer Protection",
        research_areas=("Groundwater Quality Monitoring", "Fluoride & Arsenic Remediation", "Hydrogeological Mapping", "Low-Cost Water Sensors"),
        description="Drinking water safety, fluoride, arsenic, or nitrate contamination in rural handpumps, groundwater testing, and aquifer protection.",
    ),
    TaxonomyNode(
        canonical_domain="clean-water-sanitation",
        display_domain="Water & Environmental Resources",
        subdomain="Industrial Effluent & Wastewater Treatment",
        specialisation="River Basin Remediation & Zero Liquid Discharge",
        research_areas=("Industrial Wastewater Treatment", "Textile Effluent Remediation", "River Basin Hydrology", "Membrane Filtration"),
        description="Untreated industrial or textile dyeing effluents discharged into rivers, surface water pollution, and wastewater treatment.",
    ),
    TaxonomyNode(
        canonical_domain="climate-resilience",
        display_domain="Environment & Natural Resources",
        subdomain="Biodiversity & Ecosystem Conservation",
        specialisation="Habitat Restoration & Deforestation Prevention",
        research_areas=("Biodiversity Conservation", "Deforestation Monitoring", "Wetland & Mangrove Restoration", "Ecological Modelling"),
        description="Biodiversity loss, wildlife habitat fragmentation, deforestation, coastal mangrove degradation, and ecosystem conservation.",
    ),
    TaxonomyNode(
        canonical_domain="climate-resilience",
        display_domain="Environment & Natural Resources",
        subdomain="Climate Adaptation & Urban Heat",
        specialisation="Urban Heat Island & Flood Resilience",
        research_areas=("Urban Heat Island Mitigation", "Climate Adaptation Planning", "Urban Stormwater Modelling", "Carbon Accounting"),
        description="Rising urban temperatures, heatwave vulnerability, coastal sea-level rise, and climate adaptation infrastructure.",
    ),
    # Healthcare & Public Health
    TaxonomyNode(
        canonical_domain="healthcare-access",
        display_domain="Healthcare & Public Health",
        subdomain="Rural & Primary Healthcare",
        specialisation="Maternal Health & Immunisation Logistics",
        research_areas=("Maternal & Child Health", "Vaccine Cold-Chain Logistics", "Community Health Workforce", "Primary Care Delivery"),
        description="Rural primary health centres, maternal mortality, trained midwives, childhood immunisation, and medical cold-chain gaps.",
    ),
    TaxonomyNode(
        canonical_domain="healthcare-access",
        display_domain="Healthcare & Public Health",
        subdomain="Medical Diagnostics & Epidemiology",
        specialisation="Early Disease Detection & Clinical Decision Support",
        research_areas=("Point-of-Care Diagnostics", "Epidemiological Surveillance", "Telemedicine Systems", "Infectious Disease Modelling"),
        description="Diagnostic accessibility, infectious disease outbreaks, screening for chronic or vector-borne illness, and rural telemedicine.",
    ),
    TaxonomyNode(
        canonical_domain="healthcare-access",
        display_domain="Healthcare & Public Health",
        subdomain="Mental Health & Community Wellbeing",
        specialisation="Accessible Psychosocial Support & Stigma Reduction",
        research_areas=("Community Mental Health", "Tele-Counselling Access", "Youth Psychological Wellbeing", "Public Health Psychiatry"),
        description="Mental health care shortages, adolescent anxiety or depression, rural psychological counselling, and community mental health services.",
    ),
    # Education & Human Development
    TaxonomyNode(
        canonical_domain="education-equity",
        display_domain="Education & Human Development",
        subdomain="Inclusive & Vernacular STEM Education",
        specialisation="Offline Digital Labs & Multilingual Pedagogy",
        research_areas=("Vernacular STEM Pedagogy", "Offline Adaptive Learning", "Educational Equity", "Teacher Capacity Building"),
        description="First-generation students, language barriers in STEM instruction, offline digital classrooms, school dropouts, and foundational literacy.",
    ),
    TaxonomyNode(
        canonical_domain="education-equity",
        display_domain="Education & Human Development",
        subdomain="Vocational & Workforce Skill Development",
        specialisation="Youth Employability & Technical Upskilling",
        research_areas=("Vocational Curriculum Design", "Workforce Transition", "Competency-Based Training", "Adult Literacy"),
        description="Youth unemployment, vocational skill gaps, technical training for informal workers, and school-to-work transition.",
    ),
    # Infrastructure, Urban Development & Waste
    TaxonomyNode(
        canonical_domain="waste-management",
        display_domain="Infrastructure & Circular Economy",
        subdomain="Municipal Solid Waste & Landfill Mitigation",
        specialisation="Waste Segregation, Methane Capture & Recycling",
        research_areas=("Solid Waste Segregation", "Landfill Leachate Control", "Circular Economy Logistics", "Plastic & E-Waste Recovery"),
        description="Unsegregated municipal solid waste, overflowing landfills, methane emissions, leachate pollution, and waste-picker integration.",
    ),
    TaxonomyNode(
        canonical_domain="urban-mobility",
        display_domain="Infrastructure & Urban Development",
        subdomain="Public Transit & Road Safety",
        specialisation="Last-Mile Connectivity & Pedestrian Infrastructure",
        research_areas=("Public Transit Optimisation", "Pedestrian & Road Safety", "Non-Motorised Transport", "Paratransit Integration"),
        description="Urban traffic congestion, unsafe pedestrian crossings, road accidents, public bus reliability, and last-mile commuter mobility.",
    ),
    TaxonomyNode(
        canonical_domain="urban-mobility",
        display_domain="Infrastructure & Urban Development",
        subdomain="Housing, Smart Cities & Rural Infrastructure",
        specialisation="Affordable Resilient Housing & Civic Utilities",
        research_areas=("Affordable Housing Design", "Informal Settlement Upgrading", "Rural Road & Utility Access", "Smart City Sensors"),
        description="Informal housing shortages, urban slums, rural road connectivity, civic utility access, and resilient building design.",
    ),
    # Energy & Sustainability
    TaxonomyNode(
        canonical_domain="renewable-energy",
        display_domain="Energy & Sustainability",
        subdomain="Decentralised Clean Energy & Grid Storage",
        specialisation="Solar Mini-Grids & Rural Electrification",
        research_areas=("Solar Mini-Grid Engineering", "Battery Energy Storage", "Grid Reliability & Demand Management", "Clean Cooking Transitions"),
        description="Unreliable electricity distribution, rural power outages, solar mini-grids, battery storage, and renewable energy access.",
    ),
    # Technology & Digital Society
    TaxonomyNode(
        canonical_domain="digital-inclusion",
        display_domain="Technology & Digital Society",
        subdomain="Cybersecurity, Data Privacy & AI Governance",
        specialisation="Digital Public Infrastructure & Algorithmic Accountability",
        research_areas=("Public Sector Cybersecurity", "Data Privacy & Protection", "Responsible AI Governance", "Digital Trust Frameworks"),
        description="Cybersecurity vulnerabilities in public institutions, personal data privacy breaches, algorithmic bias, and AI governance.",
    ),
    TaxonomyNode(
        canonical_domain="digital-inclusion",
        display_domain="Technology & Digital Society",
        subdomain="Digital Accessibility & Rural Connectivity",
        specialisation="Assistive Technology & Low-Bandwidth Access",
        research_areas=("Assistive & Accessible Design", "Community Broadband Networks", "Voice-First Local Interfaces", "Digital Literacy"),
        description="Digital divide, lack of internet connectivity in remote areas, assistive technology for persons with disabilities, and digital inclusion.",
    ),
    # Economics & Social Development
    TaxonomyNode(
        canonical_domain="financial-inclusion",
        display_domain="Economics & Social Development",
        subdomain="Financial Inclusion & Social Protection",
        specialisation="Microfinance, Crop Insurance & Informal Livelihoods",
        research_areas=("Rural Financial Inclusion", "Micro-Insurance Design", "Informal Economy Credit", "Poverty Alleviation Analytics"),
        description="Lack of formal credit, predatory informal lending, crop insurance gaps, poverty alleviation, and social protection delivery.",
    ),
    # Governance, Public Systems & Disaster Management
    TaxonomyNode(
        canonical_domain="disaster-response",
        display_domain="Governance & Public Systems",
        subdomain="Disaster Risk Reduction & Early Warning",
        specialisation="Multi-Hazard Alerts & Emergency Relief Logistics",
        research_areas=("Multi-Hazard Early Warning", "Disaster Relief Logistics", "Cyclone & Flood Preparedness", "Post-Disaster Recovery"),
        description="Cyclone, landslide, or flash-flood preparedness, early warning dissemination gaps, and emergency relief coordination.",
    ),
    TaxonomyNode(
        canonical_domain="public-safety",
        display_domain="Governance & Public Systems",
        subdomain="Public Safety & Civic Service Delivery",
        specialisation="Emergency Response & Institutional Transparency",
        research_areas=("Urban & Transit Safety", "Emergency Dispatch Systems", "Public Service Delivery", "Civic Governance Transparency"),
        description="Women's safety in public spaces, street lighting, slow emergency response, institutional transparency, and public service delivery.",
    ),
)


@dataclass
class TaxonomyIndex:
    nodes: tuple[TaxonomyNode, ...] = TAXONOMY_NODES
    node_embeddings: np.ndarray | None = None
    model_name: str | None = None
    version: str = TAXONOMY_VERSION


taxonomy_index = TaxonomyIndex()


def ensure_taxonomy_index() -> np.ndarray:
    """Build or refresh taxonomy embeddings if the active embedding model changed."""
    model = registry.embedding_model
    if model is None:
        raise RuntimeError("Embedding model is not loaded.")
    active_model = registry.embedding_model_name or "unknown"
    if (
        taxonomy_index.node_embeddings is not None
        and taxonomy_index.model_name == active_model
        and taxonomy_index.version == TAXONOMY_VERSION
    ):
        return taxonomy_index.node_embeddings

    texts = [
        f"{n.display_domain} | {n.subdomain} | {n.specialisation} | {', '.join(n.research_areas)}. {n.description}"
        for n in taxonomy_index.nodes
    ]
    taxonomy_index.node_embeddings = model.encode(texts, normalize_embeddings=True)
    taxonomy_index.model_name = active_model
    taxonomy_index.version = TAXONOMY_VERSION
    return taxonomy_index.node_embeddings


def get_valid_canonical_domains() -> dict[str, str]:
    """Return mapping of canonical_domain -> display_domain from TAXONOMY_NODES."""
    return {n.canonical_domain: n.display_domain for n in TAXONOMY_NODES}


def get_taxonomy_reference_summary() -> str:
    """Build a compact hierarchical taxonomy reference for LLM grounding."""
    by_domain: dict[str, list[TaxonomyNode]] = {}
    for node in TAXONOMY_NODES:
        by_domain.setdefault(node.canonical_domain, []).append(node)

    lines: list[str] = []
    for canonical, nodes in by_domain.items():
        display = nodes[0].display_domain
        lines.append(f"- {canonical} ({display}):")
        for n in nodes:
            areas = ", ".join(n.research_areas)
            lines.append(f"  * Subdomain: {n.subdomain} | Research Areas: {areas}")
    return "\n".join(lines)


def validate_academic_classification_against_taxonomy(
    primary_domain: str,
    primary_domain_label: str,
    secondary_domains: list[str],
    subdomains: list[str],
    research_areas: list[str],
) -> dict[str, object]:
    """Validate and normalize academic classification fields against the versioned taxonomy."""
    canonical_map = get_valid_canonical_domains()
    display_to_canonical = {v.lower(): k for k, v in canonical_map.items()}

    def _resolve_domain(val: str) -> str | None:
        cleaned = val.strip().lower()
        if cleaned in canonical_map:
            return cleaned
        if cleaned in display_to_canonical:
            return display_to_canonical[cleaned]
        slug = cleaned.replace(" ", "-").replace("&", "").replace("--", "-")
        if slug in canonical_map:
            return slug
        return None

    resolved_primary = _resolve_domain(primary_domain) or _resolve_domain(primary_domain_label)
    taxonomy_gap = resolved_primary is None

    norm_primary = resolved_primary or "unmapped"
    norm_primary_label = (
        canonical_map[resolved_primary]
        if resolved_primary
        else (primary_domain_label.strip() or primary_domain.strip() or "Unmapped Discipline")
    )

    norm_secondary: list[str] = []
    norm_secondary_labels: list[str] = []
    seen_sec: set[str] = {norm_primary}
    for s in secondary_domains:
        rs = _resolve_domain(s)
        if rs and rs not in seen_sec:
            seen_sec.add(rs)
            norm_secondary.append(rs)
            norm_secondary_labels.append(canonical_map[rs])

    allowed_domains = ({norm_primary} if resolved_primary else set()) | set(norm_secondary)
    valid_subdomains_by_domain: dict[str, set[str]] = {}
    valid_areas_by_domain: dict[str, set[str]] = {}
    for n in TAXONOMY_NODES:
        valid_subdomains_by_domain.setdefault(n.canonical_domain, set()).add(n.subdomain.lower())
        for ra in n.research_areas:
            valid_areas_by_domain.setdefault(n.canonical_domain, set()).add(ra.lower())

    allowed_sub_lower = set()
    allowed_area_lower = set()
    for d in allowed_domains:
        allowed_sub_lower |= valid_subdomains_by_domain.get(d, set())
        allowed_area_lower |= valid_areas_by_domain.get(d, set())

    # Keep subdomains that belong to allowed taxonomy domains, or preserve non-taxonomy only if taxonomy_gap
    clean_subdomains: list[str] = []
    seen_sub: set[str] = set()
    for sub in subdomains:
        s_clean = sub.strip()
        if not s_clean or s_clean.lower() in seen_sub:
            continue
        if not taxonomy_gap and allowed_sub_lower and s_clean.lower() not in allowed_sub_lower:
            # Check if it's a valid subdomain from an unrelated domain -> drop mismatched hierarchy
            all_known_subs = {n.subdomain.lower() for n in TAXONOMY_NODES}
            if s_clean.lower() in all_known_subs:
                continue
        seen_sub.add(s_clean.lower())
        clean_subdomains.append(s_clean)

    clean_areas: list[str] = []
    seen_areas: set[str] = set()
    for area in research_areas:
        a_clean = area.strip()
        if not a_clean or a_clean.lower() in seen_areas:
            continue
        if not taxonomy_gap and allowed_area_lower and a_clean.lower() not in allowed_area_lower:
            all_known_areas = {ra.lower() for n in TAXONOMY_NODES for ra in n.research_areas}
            if a_clean.lower() in all_known_areas:
                continue
        seen_areas.add(a_clean.lower())
        clean_areas.append(a_clean)

    return {
        "primary_domain": norm_primary,
        "primary_domain_label": norm_primary_label,
        "secondary_domains": norm_secondary,
        "secondary_domain_labels": norm_secondary_labels,
        "subdomains": clean_subdomains,
        "research_areas": clean_areas,
        "taxonomy_gap": taxonomy_gap,
    }
