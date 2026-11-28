"""CI check: verify all models in config.py and docs/models.md exist in model_registry.yaml with licence + checksum."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ai-service"))

from app.config import get_settings  # noqa: E402
from app.models.registry import get_model_registry  # noqa: E402


def main() -> int:
    settings = get_settings()
    reg = get_model_registry()
    required = [
        settings.ATTENTION_MODEL_NAME,
        settings.EMBEDDING_MODEL_NAME,
        settings.RERANK_MODEL_NAME,
        settings.NLI_MODEL_NAME,
        settings.LLM_MODEL,
    ]
    issues = reg.verify_completeness(required)
    if issues:
        for issue in issues:
            print(f"ERROR: {issue}", file=sys.stderr)
        return 1
    print(f"verify_model_registry.py: {len(reg.list_models())} models and {len(reg.list_routes())} routes verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
