"""CLI to verify consistency between PostgreSQL, chunks table, and vector store.

Usage:
  python -m app.retrieval.verify [--repair]
"""
import argparse
import json

from app.models.loader import load_all_models
from app.retrieval.indexer import index_manager


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repair", action="store_true")
    args = parser.parse_args()

    load_all_models()
    index_manager.load_all()
    report = index_manager.verify_consistency(repair=args.repair)
    print(json.dumps(report, indent=2))
    if not report["consistent"] and not args.repair:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
