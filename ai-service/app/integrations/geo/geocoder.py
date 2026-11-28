"""D2 Maps & Geographic Features: Geocoding with cache, Haversine distance, and coarse privacy protection."""

from __future__ import annotations

import hashlib
import math
from typing import Any

from app.integrations.http_client import OutboundHttpClient

SENSITIVE_DOMAINS = frozenset({"public-safety", "healthcare-access"})


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)), 3)


def coarsen_coordinates(lat: float, lon: float, precision: str = "district") -> tuple[float, float, str]:
    """Round coordinates to prevent exposing exact locations publicly."""
    if precision == "city":
        return round(lat, 2), round(lon, 2), "city"
    if precision in ("district", "state", "country"):
        return round(lat, 1), round(lon, 1), precision
    return round(lat, 2), round(lon, 2), "city"


def sanitize_public_geo(record: dict[str, Any], domain_slug: str | None = None, visibility: str = "public") -> dict[str, Any]:
    """Ensure precise coordinates never appear in public API responses or exports."""
    out = dict(record)
    if visibility != "public" or domain_slug in SENSITIVE_DOMAINS:
        out.pop("latitude", None)
        out.pop("longitude", None)
        out["geo_precision"] = "district"
        return out
    if out.get("latitude") is not None and out.get("longitude") is not None:
        lat, lon, prec = coarsen_coordinates(float(out["latitude"]), float(out["longitude"]), "city")
        out["latitude"] = lat
        out["longitude"] = lon
        out["geo_precision"] = prec
    return out


class GeocoderService:
    def __init__(self, client: OutboundHttpClient | None = None) -> None:
        self.client = client or OutboundHttpClient(fixture_mode=True, min_interval_s=1.0)
        self._cache: dict[str, dict[str, Any]] = {}

    @staticmethod
    def query_hash(query: str) -> str:
        return hashlib.sha256(query.strip().lower().encode("utf-8")).hexdigest()[:24]

    async def geocode(self, query: str) -> dict[str, Any]:
        if len(query.strip()) < 3:
            raise ValueError("Query too short for geocoding (min 3 chars)")
        qh = self.query_hash(query)
        if qh in self._cache:
            return {**self._cache[qh], "cache_hit": True}

        data = await self.client.get_json(
            "https://nominatim.openstreetmap.org/search",
            params={"q": query, "format": "json", "limit": 1},
            fixture_name="nominatim_patiala.json",
        )
        if isinstance(data, dict) and data.get("fixture"):
            res = {"lat": 30.34, "lon": 76.38, "display_name": query.strip(), "precision": "city", "provider": "nominatim-fixture"}
        elif isinstance(data, list) and data:
            res = {
                "lat": round(float(data[0]["lat"]), 2),
                "lon": round(float(data[0]["lon"]), 2),
                "display_name": str(data[0].get("display_name", query)),
                "precision": "city",
                "provider": "nominatim",
            }
        else:
            res = {"lat": None, "lon": None, "display_name": query.strip(), "precision": "unknown", "provider": "nominatim"}

        self._cache[qh] = res
        return {**res, "cache_hit": False, "attribution": "© OpenStreetMap contributors"}
