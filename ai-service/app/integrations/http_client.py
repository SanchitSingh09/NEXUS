"""Shared outbound HTTP client with hostname allow-list (SSRF defence), rate limiting, circuit breaker, and fixture mode."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from app.core.resilience import CircuitBreaker

ALLOWED_INTEGRATION_HOSTS = frozenset(
    {
        "api.openalex.org",
        "api.crossref.org",
        "api.semanticscholar.org",
        "pub.orcid.org",
        "orcid.org",
        "nominatim.openstreetmap.org",
        "api.telegram.org",
        "graph.facebook.com",
        "unstats.un.org",
    }
)


class OutboundHostBlockedError(PermissionError):
    """Raised when an outbound request targets a host not on the integration allow-list."""


class OutboundHttpClient:
    def __init__(
        self,
        *,
        user_agent: str = "NEXUS-Match/1.0 (mailto:admin@nexus-match.local)",
        fixture_mode: bool = True,
        fixtures_dir: Path | None = None,
        timeout_s: float = 10.0,
        min_interval_s: float = 0.1,
    ) -> None:
        self.user_agent = user_agent
        self.fixture_mode = fixture_mode
        self.fixtures_dir = fixtures_dir or (Path(__file__).resolve().parents[2] / "data" / "integration_fixtures")
        self.timeout_s = timeout_s
        self.min_interval_s = min_interval_s
        self._last_call: dict[str, float] = {}
        self._breakers: dict[str, CircuitBreaker] = {}

    @staticmethod
    def assert_allowed_url(url: str) -> str:
        parsed = urlparse(url)
        if parsed.scheme != "https":
            raise OutboundHostBlockedError(f"Only https:// is allowed for external integrations (got {parsed.scheme})")
        host = (parsed.hostname or "").lower()
        if host not in ALLOWED_INTEGRATION_HOSTS:
            raise OutboundHostBlockedError(f"Host {host!r} is not in ALLOWED_INTEGRATION_HOSTS")
        return host

    def _get_breaker(self, host: str) -> CircuitBreaker:
        if host not in self._breakers:
            self._breakers[host] = CircuitBreaker(name=f"ext:{host}", failure_threshold=3, reset_timeout_s=30.0)
        return self._breakers[host]

    async def get_json(
        self,
        url: str,
        *,
        params: dict[str, Any] | None = None,
        fixture_name: str | None = None,
    ) -> dict[str, Any]:
        host = self.assert_allowed_url(url)
        if self.fixture_mode:
            if fixture_name:
                fp = self.fixtures_dir / fixture_name
                if fp.exists():
                    return json.loads(fp.read_text(encoding="utf-8"))
            return {"fixture": True, "host": host, "url": url}

        breaker = self._get_breaker(host)
        if not breaker.allow_request():
            raise RuntimeError(f"Circuit breaker open for {host}")

        now = time.monotonic()
        elapsed = now - self._last_call.get(host, 0.0)
        if elapsed < self.min_interval_s:
            time.sleep(self.min_interval_s - elapsed)
        self._last_call[host] = time.monotonic()

        try:
            async with httpx.AsyncClient(timeout=self.timeout_s, follow_redirects=False) as client:
                resp = await client.get(url, params=params, headers={"User-Agent": self.user_agent})
                resp.raise_for_status()
                breaker.record_success()
                return resp.json()
        except Exception:
            breaker.record_failure()
            raise
