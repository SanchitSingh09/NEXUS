"""Versioned AI Artifact Release Gate & Release Note Generator."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def release_artifact(kind: str, version: str, note: str) -> dict[str, str]:
    subprocess.run(["python3", str(ROOT / "docs" / "check_claims.py")], check=True)
    entry = {"kind": kind, "version": version, "note": note, "claims_verified": "true"}
    log_path = ROOT / "docs" / "ai-releases.jsonl"
    with log_path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry) + "\n")
    return entry


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--kind", required=True, choices=["prompt", "model", "index", "guardrails"])
    p.add_argument("--version", required=True)
    p.add_argument("--note", default="Verified release")
    args = p.parse_args()
    print(json.dumps(release_artifact(args.kind, args.version, args.note)))
