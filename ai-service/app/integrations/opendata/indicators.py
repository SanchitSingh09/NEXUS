"""D8 Open Data & SDG Indicators ETL with region normalisation and provenance."""

from __future__ import annotations

from typing import Any

REGION_ALIASES = {
    "punjab, india": "IN-PB",
    "patiala": "IN-PB-PATIALA",
    "ludhiana": "IN-PB-LUDHIANA",
    "uttar pradesh": "IN-UP",
    "bihar": "IN-BR",
    "maharashtra": "IN-MH",
}

CURATED_INDICATORS: list[dict[str, Any]] = [
    {
        "indicator": "SH_H2O_SAFE",
        "label": "Population using safely managed drinking water (%)",
        "region": "IN-PB",
        "year": 2023,
        "value": 81.4,
        "unit": "percent",
        "source": "UN SDG Global Database / Jal Jeevan Mission",
        "licence": "CC-BY-3.0-IGO",
    },
    {
        "indicator": "EG_ACS_ELEC",
        "label": "Rural electrification access (%)",
        "region": "IN-PB",
        "year": 2023,
        "value": 99.1,
        "unit": "percent",
        "source": "UN SDG Global Database",
        "licence": "CC-BY-3.0-IGO",
    },
]


def normalize_region(raw: str) -> str:
    return REGION_ALIASES.get(raw.strip().lower(), raw.strip().upper())


def get_region_context(region: str) -> dict[str, Any]:
    norm = normalize_region(region)
    matches = [ind for ind in CURATED_INDICATORS if norm.startswith(ind["region"])]
    return {
        "region_code": norm,
        "indicators": matches,
        "disclaimer": "Indicators reflect aggregate regional statistics and lag behind current local conditions.",
    }
