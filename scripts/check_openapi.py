"""Verify FastAPI OpenAPI schema exports cleanly and matches expected Phase 12 routes."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ai-service"))

from app.main import app  # noqa: E402


def main() -> int:
    spec = app.openapi()
    paths = set(spec.get("paths", {}).keys())
    required = {"/health", "/ready", "/ai/v1/lang/detect", "/ai/v1/translate"}
    missing = required - paths
    if missing:
        print(f"ERROR: Missing OpenAPI paths: {sorted(missing)}", file=sys.stderr)
        return 1
    print(f"check_openapi.py: FastAPI OpenAPI {spec.get('openapi')} verified ({len(paths)} paths).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
