import hashlib
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.llm.fake import FakeLLMClient
from app.llm.prompts.loader import get_prompt
from app.models.loader import load_all_models
from app.schemas.problem import ProblemBreakdown, ProblemStructure
from app.services.breakdown import suggest_problem_breakdown
from app.services.extraction import extract_structure, normalize_skills_against_catalogue
from eval.prompt_eval import bootstrap_ci, cohens_kappa, compute_f1


def setup_module():
    load_all_models()


def _valid_payload(**overrides) -> dict:
    base = {
        "title_suggestion": "Solar Power for Rural Health Clinic",
        "domain": "renewable-energy",
        "secondary_domains": ["healthcare-access"],
        "subdomain": "Clinic Energy Backup",
        "sdg_tags": [7, 3],
        "required_skills": ["solar energy systems", "energy storage", "health systems strengthening"],
        "stakeholders": ["Rural Clinic", "Midwives"],
        "affected_population": "Rural patients",
        "geography": "Turkana, Kenya",
        "urgency": "high",
        "urgency_reason": "Power outages spoil vaccines and disrupt nighttime deliveries.",
        "desired_outcome": "Reliable 24/7 solar-battery backup for clinic.",
        "needs_clarification": False,
        "clarification_questions": [],
        "is_in_scope": True,
        "out_of_scope_reason": None,
        "confidence": 0.88,
    }
    base.update(overrides)
    return base


def test_schema_validators_duplicates_ranges_clarification():
    # Valid
    st = ProblemStructure.model_validate(_valid_payload())
    assert st.sdg_tags == [7, 3]

    # Duplicate primary in secondary_domains is stripped
    st2 = ProblemStructure.model_validate(
        _valid_payload(secondary_domains=["renewable-energy", "healthcare-access"])
    )
    assert st2.secondary_domains == ["healthcare-access"]

    # Invalid SDG range
    with pytest.raises(ValidationError):
        ProblemStructure.model_validate(_valid_payload(sdg_tags=[18]))

    # needs_clarification=True requires non-empty questions
    with pytest.raises(ValidationError):
        ProblemStructure.model_validate(
            _valid_payload(needs_clarification=True, clarification_questions=[])
        )

    # Empty string in skills rejected
    with pytest.raises(ValidationError):
        ProblemStructure.model_validate(
            _valid_payload(required_skills=["solar energy systems", "", "energy storage"])
        )


def test_fewshot_no_leakage_with_labelled_dataset():
    tpl = get_prompt("extract_v1_fewshot")
    ex_hashes = {
        hashlib.sha256(ex.input.strip().lower().encode("utf-8")).hexdigest()
        for ex in tpl.few_shot_examples
    }
    ds_path = Path(__file__).resolve().parents[2] / "data" / "labelled_problems.jsonl"
    for line in ds_path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        item = json.loads(line)
        h = hashlib.sha256(item["text"].strip().lower().encode("utf-8")).hexdigest()
        assert h not in ex_hashes


def test_contract_exported_json_schema_matches_pydantic():
    schema_path = Path(__file__).resolve().parents[3] / "docs" / "schemas" / "problem_structure.schema.json"
    committed = json.loads(schema_path.read_text(encoding="utf-8"))
    assert committed == ProblemStructure.model_json_schema()


@pytest.mark.anyio
async def test_pipeline_valid_repair_degrade_and_too_short():
    # 1. Too short skips LLM
    fake_unused = FakeLLMClient()
    short_res = await extract_structure("Broken water pump", llm_client=fake_unused, use_cache=False)
    assert short_res["meta"]["error_code"] == "TOO_SHORT"
    assert short_res["structure"]["needs_clarification"] is True
    assert len(fake_unused.calls) == 0

    # 2. Invalid JSON -> successful repair
    fake_repair = FakeLLMClient(responses=["{bad json", json.dumps(_valid_payload())])
    rep_res = await extract_structure(
        "Our rural health clinic loses grid electricity every evening, spoiling vaccines and forcing deliveries by flashlight.",
        variant="fewshot",
        llm_client=fake_repair,
        use_cache=False,
    )
    assert rep_res["meta"]["repaired"] is True
    assert rep_res["meta"]["error_code"] is None
    assert len(fake_repair.calls) == 2

    # 3. Invalid after repair -> graceful degradation
    fake_fail = FakeLLMClient(responses=["{bad1", "{bad2"])
    deg_res = await extract_structure(
        "Our rural health clinic loses grid electricity every evening, spoiling vaccines and forcing deliveries by flashlight.",
        variant="zeroshot",
        llm_client=fake_fail,
        use_cache=False,
    )
    assert deg_res["meta"]["error_code"] == "EXTRACTION_FAILED"
    assert deg_res["structure"]["confidence"] == 0.0
    assert deg_res["structure"]["needs_clarification"] is True


def test_skill_normalisation_three_bands():
    skills, matches = normalize_skills_against_catalogue(
        ["solar energy systems", "aquifer groundwater modelling", "zxqjv kplmn"]
    )
    assert matches[0]["band"] == "matched"
    assert matches[0]["similarity"] >= 0.75
    assert matches[-1]["band"] == "unmatched"
    assert len(skills) == 3


def test_breakdown_cycle_detection_and_repair():
    # Cycle should fail Pydantic validation
    with pytest.raises(ValidationError):
        ProblemBreakdown.model_validate(
            {
                "sub_problems": [
                    {
                        "label": "Task A",
                        "description": "Do step A first",
                        "required_skills": ["gis mapping"],
                        "estimated_effort_weeks": 2,
                        "priority": 1,
                        "depends_on": ["Task B"],
                    },
                    {
                        "label": "Task B",
                        "description": "Do step B second",
                        "required_skills": ["soil science"],
                        "estimated_effort_weeks": 2,
                        "priority": 2,
                        "depends_on": ["Task A"],
                    },
                ],
                "rationale": "Cycle test.",
            }
        )


@pytest.mark.anyio
async def test_breakdown_pipeline_repairs_cycle():
    cyclic = json.dumps(
        {
            "sub_problems": [
                {
                    "label": "Task A",
                    "description": "First step",
                    "required_skills": ["gis mapping"],
                    "estimated_effort_weeks": 2,
                    "priority": 1,
                    "depends_on": ["Task B"],
                },
                {
                    "label": "Task B",
                    "description": "Second step",
                    "required_skills": ["soil science"],
                    "estimated_effort_weeks": 3,
                    "priority": 2,
                    "depends_on": ["Task A"],
                },
            ],
            "rationale": "Test cycle.",
        }
    )
    acyclic = json.dumps(
        {
            "sub_problems": [
                {
                    "label": "Task A",
                    "description": "First step",
                    "required_skills": ["gis mapping"],
                    "estimated_effort_weeks": 2,
                    "priority": 1,
                    "depends_on": [],
                },
                {
                    "label": "Task B",
                    "description": "Second step",
                    "required_skills": ["soil science"],
                    "estimated_effort_weeks": 3,
                    "priority": 2,
                    "depends_on": ["Task A"],
                },
            ],
            "rationale": "Sequential soil and GIS workflow.",
        }
    )
    fake = FakeLLMClient(responses=[cyclic, acyclic])
    out = await suggest_problem_breakdown("Soil and GIS survey", llm_client=fake)
    assert out["meta"]["repaired"] is True
    assert len(out["breakdown"]["sub_problems"]) == 2


def test_eval_metrics_helpers():
    assert compute_f1({"a", "b"}, {"a", "c"}) == 0.5
    assert cohens_kappa(["a", "b", "a", "b"], ["a", "b", "a", "b"]) == 1.0
    ci = bootstrap_ci([1.0, 1.0, 0.0, 1.0], n_resamples=200, seed=42)
    assert 0.0 <= ci[0] <= ci[1] <= 1.0
