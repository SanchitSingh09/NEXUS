"""CI check for UI i18n catalogues: missing keys and ICU {placeholder} parity."""

from __future__ import annotations

import json
import re
from pathlib import Path

CAT_DIR = Path(__file__).resolve().parent.parent / "src" / "lib" / "i18n" / "catalogues"
PLACEHOLDER_RE = re.compile(r"\{([a-zA-Z0-9_]+)\}")


def main() -> None:
    en = json.loads((CAT_DIR / "en.json").read_text(encoding="utf-8"))
    en_keys = set(en.keys())
    for loc in ("hi", "pa", "pseudo"):
        data = json.loads((CAT_DIR / f"{loc}.json").read_text(encoding="utf-8"))
        missing = en_keys - set(data.keys())
        assert not missing, f"{loc}.json missing keys: {sorted(missing)}"
        for k in en_keys:
            src_ph = set(PLACEHOLDER_RE.findall(en[k]))
            tgt_ph = set(PLACEHOLDER_RE.findall(data[k]))
            assert src_ph == tgt_ph, f"Placeholder mismatch in {loc}.json[{k}]: {src_ph} != {tgt_ph}"
    print(f"check_i18n.py: all {len(en_keys)} keys and placeholders verified across en/hi/pa/pseudo")


if __name__ == "__main__":
    main()
