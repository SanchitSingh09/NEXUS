"""CLI to rebuild a vector & BM25 collection atomically from PostgreSQL.

Usage:
  python -m app.retrieval.rebuild --collection profiles --chunker structure_aware
"""
import argparse

from app.models.loader import load_all_models
from app.retrieval.indexer import index_manager


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--collection", choices=["profiles", "problems", "all"], default="all")
    parser.add_argument("--chunker", default=None)
    args = parser.parse_args()

    load_all_models()
    if args.collection in ("profiles", "all"):
        res = index_manager.rebuild_collection("profiles", chunker_name=args.chunker)
        print("Rebuilt profiles:", res)
    if args.collection in ("problems", "all"):
        res = index_manager.rebuild_collection("problems", chunker_name=args.chunker)
        print("Rebuilt problems:", res)


if __name__ == "__main__":
    main()
