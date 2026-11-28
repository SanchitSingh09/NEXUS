"""Generate docs/data-dictionary.md from prisma/schema.prisma (Step 12.B4)."""

from __future__ import annotations

import re
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]
_SCHEMA = _ROOT / "prisma" / "schema.prisma"
_OUT = _ROOT / "docs" / "data-dictionary.md"

_PRIVACY_BY_TABLE = {
    "users": "personal_data",
    "sessions": "personal_data",
    "researcher_profiles": "public_or_private_profile",
    "expert_profiles": "public_or_private_profile",
    "problems": "public_or_private_problem",
    "ai_requests": "operational_telemetry",
    "model_registry": "system_config",
    "task_routes": "system_config",
    "channel_identities": "personal_data_encrypted",
    "notifications_outbox": "personal_data_ephemeral",
    "geocode_cache": "derived_geo_cache",
    "voice_sessions": "operational_telemetry",
    "content_files": "private_user_upload",
    "external_records": "public_provenance",
}


def main() -> int:
    text = _SCHEMA.read_text(encoding="utf-8")
    models = re.findall(r"model\s+(\w+)\s*\{(.*?)\n\}", text, flags=re.DOTALL)
    lines = [
        "# NEXUS Match — Data Dictionary",
        "",
        "*Auto-generated from `prisma/schema.prisma` by `scripts/gen_data_dictionary.py`.*",
        "",
        "| Prisma Model | DB Table | Columns | Privacy Class |",
        "| :--- | :--- | :--- | :--- |",
    ]
    for name, body in models:
        m_map = re.search(r'@@map\("([^"]+)"\)', body)
        table = m_map.group(1) if m_map else name.lower()
        cols = [
            ln.strip().split()[0]
            for ln in body.splitlines()
            if ln.strip() and not ln.strip().startswith("//") and not ln.strip().startswith("@@")
        ]
        privacy = _PRIVACY_BY_TABLE.get(table, "application_data")
        lines.append(f"| `{name}` | `{table}` | {len(cols)} | `{privacy}` |")

    _OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"gen_data_dictionary.py: documented {len(models)} models in docs/data-dictionary.md")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
