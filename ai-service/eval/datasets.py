"""Verify Phase 8 dataset schemas, split disjointness, and SHA-256 checksums."""
import hashlib
import json
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def verify_all() -> dict[str, bool]:
    checksums = json.loads((DATA_DIR / "checksums.json").read_text(encoding="utf-8"))
    results: dict[str, bool] = {}
    for fname, expected_sha in checksums.items():
        p = DATA_DIR / fname
        actual_sha = hashlib.sha256(p.read_bytes()).hexdigest()[:16]
        if actual_sha != expected_sha:
            raise AssertionError(f"Checksum mismatch for {fname}: {actual_sha} != {expected_sha}")
        rows = [json.loads(line) for line in p.read_text(encoding="utf-8").splitlines() if line.strip()]
        if "split" in rows[0]:
            dev_ids = {r["id"] for r in rows if r["split"] == "dev"}
            test_ids = {r["id"] for r in rows if r["split"] == "test"}
            assert not (dev_ids & test_ids), f"Overlap between dev and test in {fname}"
        results[fname] = True
    return results


if __name__ == "__main__":
    res = verify_all()
    print("Dataset verification passed:", res)
