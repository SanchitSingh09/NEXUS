import json
from functools import lru_cache
from pathlib import Path

import yaml

from app.llm.prompts.base import FewShotExample, PromptTemplate
from app.schemas.problem import ProblemBreakdown, ProblemStructure, ProblemStructureCoT

PROMPTS_DIR = Path(__file__).resolve().parent


@lru_cache
def load_prompt_registry() -> dict[str, PromptTemplate]:
    yaml_path = PROMPTS_DIR / "templates.yaml"
    raw = yaml.safe_load(yaml_path.read_text(encoding="utf-8"))
    variants = raw["variants"]

    schema_map = {
        "extract_v1_zeroshot": ProblemStructure.model_json_schema(),
        "extract_v1_fewshot": ProblemStructure.model_json_schema(),
        "extract_v1_cot": ProblemStructureCoT.model_json_schema(),
        "extract_v1_cot_twostep_reason": None,
        "extract_v1_cot_twostep_format": ProblemStructure.model_json_schema(),
        "breakdown_v1": ProblemBreakdown.model_json_schema(),
    }

    registry: dict[str, PromptTemplate] = {}
    for key, cfg in variants.items():
        examples: list[FewShotExample] = []
        if "examples_file" in cfg:
            ex_path = PROMPTS_DIR / cfg["examples_file"]
            for line in ex_path.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    examples.append(FewShotExample.model_validate(json.loads(line)))

        registry[key] = PromptTemplate(
            name=cfg["name"],
            version=str(cfg["version"]),
            system=cfg["system"],
            user_template=cfg["user_template"],
            few_shot_examples=examples,
            output_schema=schema_map.get(key),
        )
    return registry


def get_prompt(name: str) -> PromptTemplate:
    reg = load_prompt_registry()
    if name not in reg:
        raise KeyError(f"Unknown prompt template: {name}")
    return reg[name]
