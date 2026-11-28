from dataclasses import dataclass, field

import httpx
import numpy as np

from app.config import get_settings
from app.core.logging import get_logger
from app.models.registry import registry
from app.schemas.problem import BUNDLED_DOMAIN_ENUM, SDG_NAMES

logger = get_logger("services.catalogue")

BUNDLED_SKILLS = [
    "Machine Learning", "Deep Learning", "Natural Language Processing", "Computer Vision",
    "Data Engineering", "Data Pipeline Design", "SQL", "Epidemiology", "Biostatistics",
    "Community Health Worker Training", "Health Systems Strengthening", "WASH Programming",
    "Maternal and Child Health", "Infectious Disease Modelling", "Health Economics",
    "Civil Engineering", "Structural Engineering", "Water Resources Engineering",
    "Transport Planning", "Sanitation Infrastructure Design", "GIS Mapping", "Remote Sensing",
    "Spatial Analysis", "QGIS", "Google Earth Engine", "LiDAR Processing", "Agronomy",
    "Soil Science", "Precision Agriculture", "Crop Modelling", "Agroforestry",
    "Irrigation Engineering", "Post-Harvest Management", "Seed Systems", "Policy Analysis",
    "Regulatory Frameworks", "Public Administration", "Impact Evaluation", "Public Procurement",
    "Community Outreach", "Participatory Research", "Gender Mainstreaming",
    "Social Enterprise Development", "Behaviour Change Communication", "Livelihoods Programming",
    "Development Economics", "Microfinance", "Financial Modelling", "Mobile Money Systems",
    "Impact Investment", "Agricultural Finance", "Cost-Benefit Analysis", "Solar Energy Systems",
    "Wind Energy", "Energy Storage", "Mini-Grid Design", "Energy Policy", "Energy Auditing",
    "Demand-Side Management", "Climate Modelling", "Carbon Accounting",
    "Environmental Impact Assessment", "Ecosystem Restoration", "Disaster Risk Reduction",
    "Wetland Management", "Air Quality Monitoring", "Full-Stack Development",
    "Mobile App Development", "API Design", "Cloud Architecture", "Cybersecurity", "IoT Systems",
    "Curriculum Design", "EdTech Design", "Teacher Training", "Early Childhood Education",
    "STEM Education", "Distance Learning", "Urban Planning", "Housing Policy",
    "Smart City Design", "Waste Collection Logistics", "Informal Settlement Upgrading",
    "Randomised Controlled Trials", "Mixed Methods Research", "Survey Design",
    "Systematic Review", "Ethnography", "Qualitative Data Analysis", "Science Communication",
    "Stakeholder Engagement", "Data Visualisation",
]

BUNDLED_DOMAIN_DESCRIPTIONS: dict[str, str] = {
    "healthcare-access": "Healthcare delivery, telemedicine, diagnostics, maternal health, and community health workers.",
    "clean-water-sanitation": "Safe drinking water, fluoride/arsenic filtration, wastewater treatment, WASH, and water pipes.",
    "sustainable-agriculture": "Climate-smart farming, soil health, irrigation, smallholder productivity, and post-harvest cold chain.",
    "climate-resilience": "Climate adaptation, urban flood mitigation, heat islands, carbon measurement, and ecosystem restoration.",
    "education-equity": "Quality education, reducing school dropout, teacher training, STEM labs, and offline EdTech.",
    "urban-mobility": "Public transport, paratransit, pedestrian safety, e-rickshaws, and last-mile connectivity.",
    "waste-management": "Municipal solid waste, e-waste, plastics, composting, circular economy, and waste pickers.",
    "renewable-energy": "Solar mini-grids, wind energy, battery storage, rural electrification, and clean energy policy.",
    "public-safety": "Crime prevention, women's safety in transit, street lighting, and emergency response.",
    "financial-inclusion": "Microfinance, digital credit, crop insurance, mobile money, and financial literacy.",
    "disaster-response": "Early warning systems, cyclone shelters, landslide alerts, and emergency relief logistics.",
    "digital-inclusion": "Rural broadband mesh, digital literacy, assistive technology, and voice-first interfaces.",
}


@dataclass
class CatalogueCache:
    skills: list[dict[str, str]] = field(default_factory=list)
    skill_embeddings: np.ndarray | None = None
    domain_slugs: list[str] = field(default_factory=lambda: list(BUNDLED_DOMAIN_ENUM))
    domain_embeddings: np.ndarray | None = None
    sdg_numbers: list[int] = field(default_factory=lambda: list(SDG_NAMES.keys()))
    sdg_embeddings: np.ndarray | None = None
    initialized: bool = False


catalogue = CatalogueCache()


def init_catalogue() -> None:
    if catalogue.initialized or registry.embedding_model is None:
        return
    settings = get_settings()

    skills: list[dict[str, str]] = []
    try:
        res = httpx.get(f"{settings.WEB_API_BASE_URL}/api/v1/skills?limit=200", timeout=2.0)
        if res.status_code == 200:
            data = res.json().get("data", [])
            skills = [{"id": s["id"], "name": s["name"]} for s in data]
    except Exception:
        pass

    if not skills:
        skills = [{"id": f"bundled-{i}", "name": name} for i, name in enumerate(BUNDLED_SKILLS)]

    model = registry.embedding_model
    skill_names = [s["name"] for s in skills]
    catalogue.skills = skills
    catalogue.skill_embeddings = model.encode(skill_names, normalize_embeddings=True)

    domain_texts = [f"{slug}: {BUNDLED_DOMAIN_DESCRIPTIONS.get(slug, slug)}" for slug in catalogue.domain_slugs]
    catalogue.domain_embeddings = model.encode(domain_texts, normalize_embeddings=True)

    sdg_texts = [f"SDG {num}: {SDG_NAMES[num]}" for num in catalogue.sdg_numbers]
    catalogue.sdg_embeddings = model.encode(sdg_texts, normalize_embeddings=True)
    catalogue.initialized = True
    logger.info("catalogue_initialized", skills=len(skills), domains=len(catalogue.domain_slugs))
