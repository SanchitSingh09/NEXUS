"""Build data/retrieval_eval.jsonl (30 problems: 25 normal + 5 hard, split 15 dev / 15 test) using seeded DB profiles."""
import json
from pathlib import Path

from app.retrieval.db_loader import fetch_discoverable_profile_docs, fetch_public_problems, get_pg_conn
from app.retrieval.documents import build_profile_bio_document

DATA_DIR = Path(__file__).resolve().parent


def main() -> None:
    with get_pg_conn() as conn:
        problems = fetch_public_problems(conn)
        profiles = fetch_discoverable_profile_docs(conn)

    profile_docs = [build_profile_bio_document(p) for p in profiles]

    # Pick 25 normal + 5 hard problems deterministically
    normal = [p for p in problems if len(p["description"]) >= 200][:25]
    hard = [p for p in problems if p not in normal][:5]
    selected = normal + hard

    lines = []
    for idx, prob in enumerate(selected):
        split = "dev" if idx < 15 else "test"
        p_domain = prob.get("domain_slug") or "public-safety"
        p_words = set((prob["title"] + " " + prob["description"]).lower().split())

        # Assign graded relevance labels (2 = strong domain + keyword fit, 1 = same domain/partial)
        rel_map: dict[str, int] = {}
        for pdoc in profile_docs:
            pid = pdoc.metadata["profile_id"]
            p_doms = set(pdoc.metadata.get("domains") or [])
            d_words = set(pdoc.text.lower().split())
            overlap = len(p_words & d_words)
            if p_domain in p_doms and overlap >= 8:
                rel_map[pid] = 2
            elif p_domain in p_doms:
                rel_map[pid] = 1

        # Keep up to 8 relevant profiles per problem
        sorted_rels = sorted(rel_map.items(), key=lambda x: (-x[1], x[0]))[:8]
        if not sorted_rels and profile_docs:
            sorted_rels = [(profile_docs[0].metadata["profile_id"], 1)]

        lines.append(
            json.dumps(
                {
                    "problem_id": str(prob["id"]),
                    "split": split,
                    "is_hard": idx >= 25,
                    "domain": p_domain,
                    "query": f"{prob['title']}. {prob['description'][:400]}",
                    "relevance": dict(sorted_rels),
                },
                ensure_ascii=False,
            )
        )

    out = DATA_DIR / "retrieval_eval.jsonl"
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {len(lines)} retrieval eval items (15 dev, 15 test) to {out}")


if __name__ == "__main__":
    main()
