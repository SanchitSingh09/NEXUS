import json
from typing import Any

from pydantic import ValidationError

from app.llm.base import LLMClient, LLMMessage
from app.llm.factory import get_llm_client
from app.llm.prompts.loader import get_prompt
from app.schemas.problem import ProblemBreakdown, ProblemStructure
from app.services.extraction import _strip_json_fences


async def suggest_problem_breakdown(
    text: str,
    structure: ProblemStructure | dict[str, Any] | None = None,
    llm_client: LLMClient | None = None,
) -> dict[str, Any]:
    llm = llm_client or get_llm_client()
    tpl = get_prompt("breakdown_v1")
    schema_dict = ProblemBreakdown.model_json_schema()

    if isinstance(structure, ProblemStructure):
        title = structure.title_suggestion
        domain: str = structure.domain
        skills = ", ".join(structure.required_skills)
    elif isinstance(structure, dict):
        title = str(structure.get("title_suggestion", "Societal Challenge"))
        domain = str(structure.get("domain", "public-safety"))
        skills = ", ".join(structure.get("required_skills", []))
    else:
        title = "Societal Challenge"
        domain = "public-safety"
        skills = "stakeholder engagement, field engineering"

    res = await llm.generate(
        tpl.render(problem_text=text, title=title, domain=domain, skills=skills),
        temperature=0.0,
        max_tokens=800,
        json_schema=schema_dict,
        seed=42,
    )

    repaired = False
    try:
        data = json.loads(_strip_json_fences(res.text))
        parsed = ProblemBreakdown.model_validate(data)
    except (json.JSONDecodeError, ValidationError) as err:
        repaired = True
        repair_msgs = [
            LLMMessage(
                role="system",
                content="Fix the ProblemBreakdown JSON. Ensure dependencies reference existing labels and form NO cycles.",
            ),
            LLMMessage(
                role="user",
                content=f"Error: {str(err)[:500]}\nInvalid JSON: {res.text[:1500]}",
            ),
        ]
        res2 = await llm.generate(
            repair_msgs,
            temperature=0.0,
            max_tokens=800,
            json_schema=schema_dict,
            seed=42,
        )
        data2 = json.loads(_strip_json_fences(res2.text))
        parsed = ProblemBreakdown.model_validate(data2)

    return {
        "breakdown": parsed.model_dump(),
        "meta": {
            "prompt_version": tpl.prompt_version,
            "model": res.model,
            "repaired": repaired,
            "latency_ms": res.latency_ms,
        },
    }
