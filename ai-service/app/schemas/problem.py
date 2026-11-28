from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

BUNDLED_DOMAIN_ENUM = [
    "healthcare-access",
    "clean-water-sanitation",
    "sustainable-agriculture",
    "climate-resilience",
    "education-equity",
    "urban-mobility",
    "waste-management",
    "renewable-energy",
    "public-safety",
    "financial-inclusion",
    "disaster-response",
    "digital-inclusion",
]

DomainSlug = Literal[
    "healthcare-access",
    "clean-water-sanitation",
    "sustainable-agriculture",
    "climate-resilience",
    "education-equity",
    "urban-mobility",
    "waste-management",
    "renewable-energy",
    "public-safety",
    "financial-inclusion",
    "disaster-response",
    "digital-inclusion",
]

SDG_NAMES: dict[int, str] = {
    1: "No Poverty",
    2: "Zero Hunger",
    3: "Good Health and Well-being",
    4: "Quality Education",
    5: "Gender Equality",
    6: "Clean Water and Sanitation",
    7: "Affordable and Clean Energy",
    8: "Decent Work and Economic Growth",
    9: "Industry, Innovation and Infrastructure",
    10: "Reduced Inequalities",
    11: "Sustainable Cities and Communities",
    12: "Responsible Consumption and Production",
    13: "Climate Action",
    14: "Life Below Water",
    15: "Life on Land",
    16: "Peace, Justice and Strong Institutions",
    17: "Partnerships for the Goals",
}


def _dedup_trimmed(items: list[str], lowercase: bool = False) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for raw in items:
        val = raw.strip()
        if not val:
            raise ValueError("List items must not be empty strings")
        if lowercase:
            val = val.lower()
        key = val.lower()
        if key not in seen:
            seen.add(key)
            out.append(val)
    return out


class ProblemStructure(BaseModel):
    title_suggestion: str = Field(min_length=3, max_length=140)
    domain: DomainSlug
    secondary_domains: list[DomainSlug] = Field(default_factory=list, max_length=2)
    subdomain: str = Field(min_length=2, max_length=80)
    sdg_tags: list[int] = Field(min_length=1, max_length=3)
    required_skills: list[str] = Field(min_length=3, max_length=10)
    stakeholders: list[str] = Field(default_factory=list, max_length=8)
    affected_population: str | None = None
    geography: str | None = None
    urgency: Literal["low", "medium", "high", "critical"]
    urgency_reason: str = Field(min_length=3, max_length=240)
    desired_outcome: str | None = Field(default=None, max_length=300)
    needs_clarification: bool
    clarification_questions: list[str] = Field(default_factory=list, max_length=3)
    is_in_scope: bool
    out_of_scope_reason: str | None = None
    confidence: float = Field(ge=0.0, le=1.0)

    @field_validator("title_suggestion")
    @classmethod
    def check_title(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("title_suggestion cannot be empty")
        if len(s.split()) > 12:
            s = " ".join(s.split()[:12])
        return s

    @field_validator("subdomain", "urgency_reason")
    @classmethod
    def check_non_empty_str(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Field cannot be empty")
        return s

    @field_validator("affected_population", "geography", "desired_outcome", "out_of_scope_reason")
    @classmethod
    def normalize_optional_str(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        return s or None

    @field_validator("sdg_tags")
    @classmethod
    def check_sdgs(cls, v: list[int]) -> list[int]:
        seen: set[int] = set()
        out: list[int] = []
        for num in v:
            if num < 1 or num > 17:
                raise ValueError(f"SDG number must be between 1 and 17, got {num}")
            if num not in seen:
                seen.add(num)
                out.append(num)
        if not out:
            raise ValueError("At least one SDG tag is required")
        return out[:3]

    @field_validator("required_skills")
    @classmethod
    def check_skills(cls, v: list[str]) -> list[str]:
        cleaned = _dedup_trimmed(v, lowercase=True)
        for sk in cleaned:
            if len(sk.split()) > 4:
                raise ValueError(f"Skill '{sk}' exceeds 4 words")
        if len(cleaned) < 3 or len(cleaned) > 10:
            raise ValueError("required_skills must contain 3 to 10 unique skills")
        return cleaned

    @field_validator("stakeholders", "clarification_questions")
    @classmethod
    def check_string_lists(cls, v: list[str]) -> list[str]:
        return _dedup_trimmed(v, lowercase=False)

    @model_validator(mode="after")
    def check_cross_fields(self) -> "ProblemStructure":
        # secondary_domains must not repeat primary domain
        sec: list[DomainSlug] = []
        for d in self.secondary_domains:
            if d != self.domain and d not in sec:
                sec.append(d)
        self.secondary_domains = sec[:2]

        if self.needs_clarification and len(self.clarification_questions) == 0:
            raise ValueError("clarification_questions must be non-empty when needs_clarification is true")
        if not self.is_in_scope and not self.out_of_scope_reason:
            raise ValueError("out_of_scope_reason must be provided when is_in_scope is false")
        return self


class ProblemStructureCoT(ProblemStructure):
    """Chain-of-thought variant: scratchpad is placed FIRST in JSON schema so small models reason before answering."""

    scratchpad: str = Field(min_length=5, max_length=1200)

    @classmethod
    def model_json_schema(cls, *args, **kwargs):  # type: ignore[override]
        schema = super().model_json_schema(*args, **kwargs)
        props = schema.get("properties", {})
        if "scratchpad" in props:
            ordered = {"scratchpad": props["scratchpad"]}
            for k, v in props.items():
                if k != "scratchpad":
                    ordered[k] = v
            schema["properties"] = ordered
        return schema


class SubProblem(BaseModel):
    label: str = Field(min_length=2, max_length=80)
    description: str = Field(min_length=5, max_length=280)
    required_skills: list[str] = Field(min_length=1, max_length=6)
    estimated_effort_weeks: int = Field(ge=1, le=26)
    priority: int = Field(ge=1, le=5)
    depends_on: list[str] = Field(default_factory=list)

    @field_validator("required_skills")
    @classmethod
    def norm_skills(cls, v: list[str]) -> list[str]:
        return _dedup_trimmed(v, lowercase=True)


class ProblemBreakdown(BaseModel):
    sub_problems: list[SubProblem] = Field(min_length=1, max_length=5)
    rationale: str = Field(min_length=5, max_length=400)

    @model_validator(mode="after")
    def validate_dag(self) -> "ProblemBreakdown":
        labels = {sp.label for sp in self.sub_problems}
        if len(labels) != len(self.sub_problems):
            raise ValueError("Sub-problem labels must be unique")

        adj: dict[str, list[str]] = {sp.label: [] for sp in self.sub_problems}
        for sp in self.sub_problems:
            for dep in sp.depends_on:
                if dep not in labels:
                    raise ValueError(f"Dependency '{dep}' does not match any sub-problem label")
                if dep == sp.label:
                    raise ValueError(f"Sub-problem '{sp.label}' cannot depend on itself")
                adj[sp.label].append(dep)

        # Cycle detection via Kahn's / DFS 3-color
        state: dict[str, int] = {lbl: 0 for lbl in labels}  # 0=unvisited, 1=visiting, 2=done

        def dfs(node: str) -> None:
            state[node] = 1
            for nxt in adj[node]:
                if state[nxt] == 1:
                    raise ValueError(f"Dependency cycle detected involving '{node}' -> '{nxt}'")
                if state[nxt] == 0:
                    dfs(nxt)
            state[node] = 2

        for lbl in labels:
            if state[lbl] == 0:
                dfs(lbl)
        return self
