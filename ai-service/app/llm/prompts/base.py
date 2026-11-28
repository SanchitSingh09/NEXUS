from typing import Any

from pydantic import BaseModel, Field

from app.llm.base import LLMMessage


class FewShotExample(BaseModel):
    input: str
    output: dict[str, Any]


class PromptTemplate(BaseModel):
    name: str
    version: str
    system: str
    user_template: str
    few_shot_examples: list[FewShotExample] = Field(default_factory=list)
    output_schema: dict[str, Any] | None = None

    @property
    def prompt_version(self) -> str:
        return f"{self.name}:{self.version}"

    def render(self, **vars: Any) -> list[LLMMessage]:
        messages: list[LLMMessage] = [LLMMessage(role="system", content=self.system.strip())]
        for ex in self.few_shot_examples:
            ex_vars = {**vars, "problem_text": ex.input}
            messages.append(
                LLMMessage(
                    role="user",
                    content=self.user_template.format(**ex_vars),
                )
            )
            import json
            messages.append(LLMMessage(role="assistant", content=json.dumps(ex.output, ensure_ascii=False)))

        messages.append(LLMMessage(role="user", content=self.user_template.format(**vars)))
        return messages
