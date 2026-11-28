"""Phase 12 Model Inventory, Registry, Routing, and Licence Verification."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field


@dataclass
class ModelRegistry:
    tokenizers: dict[str, tuple[str, Any]] = field(default_factory=dict)
    attention_model: Any = None
    attention_tokenizer: Any = None
    attention_model_name: str = ""
    embedding_model: Any = None
    embedding_model_name: str = ""
    loaded: bool = False
    load_time_seconds: float = 0.0
    load_error: str | None = None


registry = ModelRegistry()

_DEFAULT_REGISTRY_PATH = Path(__file__).resolve().parents[2] / "config" / "model_registry.yaml"

RESTRICTED_LICENCE_KEYWORDS = ("non-commercial", "nc", "research-only", "cc-by-nc", "restricted")


class ModelEntry(BaseModel):
    id: str
    kind: str
    name: str
    provider: str
    model_id: str
    revision: str | None = None
    version_label: str = "v1.0"
    parameters: str | int | None = None
    context_length: int | None = None
    embedding_dim: int | None = None
    languages: list[str] = Field(default_factory=list)
    modalities: list[str] = Field(default_factory=list)
    licence: str
    licence_restrictions: str = "none"
    source_url: str | None = None
    checksum: str
    quantization: str = "none"
    hardware_requirements: dict[str, Any] = Field(default_factory=dict)
    cost_model: dict[str, Any] = Field(default_factory=dict)
    rate_limits: dict[str, Any] = Field(default_factory=dict)
    data_policy: dict[str, Any] = Field(default_factory=dict)
    status: str = "active"

    @property
    def allows_personal_data(self) -> bool:
        return bool(self.data_policy.get("allows_personal_data", False))

    @property
    def allows_private_problem(self) -> bool:
        return bool(self.data_policy.get("allows_private_problem", False))

    @property
    def is_hosted(self) -> bool:
        return self.provider.startswith("hosted:")

    @property
    def has_restricted_licence(self) -> bool:
        combined = f"{self.licence} {self.licence_restrictions}".lower()
        return any(kw in combined for kw in RESTRICTED_LICENCE_KEYWORDS)


class TaskRouteEntry(BaseModel):
    task: str
    primary_model_id: str
    fallback_chain: list[str] = Field(default_factory=list)
    params: dict[str, Any] = Field(default_factory=dict)
    prompt_version: str = "v1"
    canary_percent: int = 0
    canary_model_id: str | None = None


class ModelRegistryService:
    def __init__(self, path: Path | None = None) -> None:
        self.path = path or _DEFAULT_REGISTRY_PATH
        self._models: dict[str, ModelEntry] = {}
        self._routes: dict[str, TaskRouteEntry] = {}
        self.reload()

    def reload(self) -> None:
        raw = yaml.safe_load(self.path.read_text(encoding="utf-8")) or {}
        self._models = {}
        for item in raw.get("models", []):
            entry = ModelEntry(**item)
            self._models[entry.id] = entry
        self._routes = {}
        for task_name, route in (raw.get("task_routes") or {}).items():
            self._routes[task_name] = TaskRouteEntry(task=task_name, **route)

    def list_models(self, kind: str | None = None) -> list[ModelEntry]:
        vals = list(self._models.values())
        return [m for m in vals if kind is None or m.kind == kind]

    def get_model(self, registry_id: str) -> ModelEntry:
        if registry_id not in self._models:
            raise KeyError(f"Unknown model registry id: {registry_id}")
        return self._models[registry_id]

    def find_by_model_id(self, model_id: str) -> ModelEntry | None:
        for m in self._models.values():
            if m.model_id == model_id:
                return m
        return None

    def get_route(self, task: str) -> TaskRouteEntry:
        if task not in self._routes:
            raise KeyError(f"Unknown task route: {task}")
        return self._routes[task]

    def list_routes(self) -> dict[str, TaskRouteEntry]:
        return dict(self._routes)

    def set_route(self, task: str, primary_model_id: str, canary_percent: int = 0, canary_model_id: str | None = None) -> TaskRouteEntry:
        self.get_model(primary_model_id)
        if canary_model_id:
            self.get_model(canary_model_id)
        existing = self._routes.get(task) or TaskRouteEntry(task=task, primary_model_id=primary_model_id)
        updated = existing.model_copy(
            update={
                "primary_model_id": primary_model_id,
                "canary_percent": max(0, min(100, canary_percent)),
                "canary_model_id": canary_model_id,
            }
        )
        self._routes[task] = updated
        return updated

    def resolve_candidate_chain(self, task: str, user_id: str | None = None) -> list[tuple[str, ModelEntry]]:
        """Return ordered [(route_arm, ModelEntry), ...] with stable user-hash canary."""
        route = self.get_route(task)
        ordered: list[tuple[str, ModelEntry]] = []
        use_canary = False
        if route.canary_model_id and route.canary_percent > 0 and user_id:
            bucket = int(hashlib.sha256(f"{task}:{user_id}".encode("utf-8")).hexdigest()[:8], 16) % 100
            if bucket < route.canary_percent:
                use_canary = True
        if use_canary and route.canary_model_id:
            ordered.append(("canary", self.get_model(route.canary_model_id)))
        ordered.append(("primary", self.get_model(route.primary_model_id)))
        for idx, fb_id in enumerate(route.fallback_chain, start=1):
            if fb_id in self._models:
                ordered.append((f"fallback_{idx}", self._models[fb_id]))
        return ordered

    def verify_completeness(self, required_model_ids: list[str]) -> list[str]:
        """Return missing or invalid entries (missing licence or checksum)."""
        issues: list[str] = []
        for mid in required_model_ids:
            entry = self.find_by_model_id(mid)
            if not entry:
                issues.append(f"Missing registry entry for model_id: {mid}")
        for m in self._models.values():
            if not m.licence.strip():
                issues.append(f"Model {m.id} missing licence")
            if not m.checksum.strip():
                issues.append(f"Model {m.id} missing checksum/digest")
            if m.status == "active" and m.has_restricted_licence:
                issues.append(f"Model {m.id} has restricted licence ({m.licence_restrictions}) but status=active")
        return issues


@lru_cache
def get_model_registry() -> ModelRegistryService:
    return ModelRegistryService()
