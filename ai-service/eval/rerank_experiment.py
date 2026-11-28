"""Reranker & scoring weight tuning experiment on Phase 3 dev/test splits -> reports/rerank.json & docs/rerank-report.md."""
import asyncio
import json
import statistics
import time
from pathlib import Path
from typing import Any

from app.config import get_settings
from app.models.loader import load_all_models
from app.retrieval.db_loader import get_pg_conn
from app.retrieval.fusion import aggregate_profiles, build_problem_queries, rrf_fuse
from app.retrieval.indexer import index_manager
from app.retrieval.rerank import CrossEncoderReranker, NoneReranker, RerankCandidate
from app.scoring.final_score import DEFAULT_SCORING_CONFIG, score_candidates
from eval.chunking_experiment import bootstrap_ci, compute_metrics

ROOT = Path(__file__).resolve().parent.parent


def _load_eval_items() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    items = [json.loads(line) for line in (ROOT / "data" / "retrieval_eval.jsonl").read_text().splitlines() if line.strip()]
    return [x for x in items if x["split"] == "dev"], [x for x in items if x["split"] == "test"]


def _fetch_problems_map(ids: list[str]) -> dict[str, dict[str, Any]]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'SELECT id, title, description, urgency::text, structured FROM problems WHERE id = ANY(%s)',
                (ids,),
            )
            return {r["id"]: dict(r) for r in cur.fetchall()}


def _fetch_chunk_texts(cids: list[str]) -> dict[str, str]:
    if not cids:
        return {}
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT chunk_id, text FROM chunks WHERE chunk_id = ANY(%s)', (cids,))
            return {r["chunk_id"]: r["text"] for r in cur.fetchall()}


async def eval_reranker(name: str, reranker: Any, items: list[dict[str, Any]], pmap: dict[str, dict[str, Any]]) -> dict[str, Any]:
    store = index_manager.stores["profiles"]
    bm25 = index_manager.bm25["profiles"]
    settings = get_settings()

    ndcg5s, ndcg10s, mrrs, r5s, lats = [], [], [], [], []
    top1_list: list[str | None] = []
    per_item: list[dict[str, Any]] = []

    for it in items:
        prob = pmap[it["problem_id"]]
        queries = build_problem_queries(prob)
        ranked_lists, is_sem = [], []
        for q in queries:
            qv = index_manager.embedder.embed_query(q)
            vres = store.search(qv, k=50, flt={"exclude_closed": True})
            ranked_lists.append([(h.chunk_id, h.score, h.metadata, []) for h in vres.hits])
            is_sem.append(True)
            bres = bm25.search(q, k=50, flt={"exclude_closed": True})
            ranked_lists.append([(h.chunk_id, h.score, h.metadata, h.matched_terms) for h in bres])
            is_sem.append(False)

        agg = aggregate_profiles(rrf_fuse(ranked_lists, k=settings.RRF_K, is_semantic=is_sem))[:30]
        cids = [ch.chunk_id for ap in agg for ch in ap.supporting_chunks]
        ctext = _fetch_chunk_texts(cids)
        cands = [
            RerankCandidate(
                profile_id=ap.profile_id,
                profile_type=ap.profile_type,
                fused_score=ap.score,
                chunks=[{"chunk_id": ch.chunk_id, "score": ch.semantic_score or 0.0, "text": ctext.get(ch.chunk_id, "")} for ch in ap.supporting_chunks],
                metadata=ap.supporting_chunks[0].metadata if ap.supporting_chunks else {},
            )
            for ap in agg
        ]

        t0 = time.perf_counter()
        reranked, _ = await reranker.rerank(queries[0], cands, time_budget_s=10.0)
        lat_ms = (time.perf_counter() - t0) * 1000.0
        lats.append(lat_ms)

        ranked_pids = [r.profile_id for r in reranked]
        top1_list.append(ranked_pids[0] if ranked_pids else None)
        met = compute_metrics(ranked_pids, it["relevance"])
        ndcg10s.append(met["ndcg_10"])
        r5s.append(met["recall_5"])
        mrrs.append(met["mrr"])
        # nDCG@5 approximation from first 5
        rel_set = set(it["relevance"].keys())
        import math
        dcg5 = sum((1.0 / math.log2(i + 2)) for i, p in enumerate(ranked_pids[:5]) if p in rel_set)
        idcg5 = sum((1.0 / math.log2(i + 2)) for i in range(min(5, len(rel_set))))
        ndcg5 = dcg5 / idcg5 if idcg5 > 0 else 0.0
        ndcg5s.append(ndcg5)
        per_item.append({"problem_id": it["problem_id"], "title": prob["title"][:60], "ndcg5": round(ndcg5, 4), "ndcg10": round(met["ndcg_10"], 4)})

    lo, hi = bootstrap_ci(ndcg10s)
    return {
        "name": name,
        "ndcg_5": round(statistics.mean(ndcg5s), 4),
        "ndcg_10": round(statistics.mean(ndcg10s), 4),
        "ndcg_10_ci95": [lo, hi],
        "mrr": round(statistics.mean(mrrs), 4),
        "recall_5": round(statistics.mean(r5s), 4),
        "latency_p50_ms": round(statistics.median(lats), 2),
        "top1_list": top1_list,
        "per_item": per_item,
    }


async def main_async() -> None:
    load_all_models()
    index_manager.load_all()
    dev, test = _load_eval_items()
    pmap = _fetch_problems_map([x["problem_id"] for x in dev + test])

    r0 = NoneReranker()
    r1_max = CrossEncoderReranker("cross-encoder/ms-marco-MiniLM-L-6-v2", agg_mode="max")
    r1_mix = CrossEncoderReranker("cross-encoder/ms-marco-MiniLM-L-6-v2", agg_mode="max_plus_mean3")

    dev_res = [
        await eval_reranker("R0_none", r0, dev, pmap),
        await eval_reranker("R1_ce_max", r1_max, dev, pmap),
        await eval_reranker("R1_ce_max_plus_mean3", r1_mix, dev, pmap),
    ]
    best_dev = max(dev_res, key=lambda x: x["ndcg_10"])

    test_r0 = await eval_reranker("R0_none", r0, test, pmap)
    test_r1 = await eval_reranker("R1_ce_max_plus_mean3", r1_mix, test, pmap)

    flips = sum(1 for a, b in zip(test_r0["top1_list"], test_r1["top1_list"]) if a != b)
    stability = round(1.0 - (flips / max(1, len(test))), 4)

    # Compare 5 improved & 5 degraded between R0 and R1 on dev+test combined
    all_r0 = dev_res[0]["per_item"] + test_r0["per_item"]
    all_r1 = dev_res[2]["per_item"] + test_r1["per_item"]
    diffs = [
        {
            "problem_id": a["problem_id"],
            "title": a["title"],
            "r0_ndcg10": a["ndcg10"],
            "r1_ndcg10": b["ndcg10"],
            "delta": round(b["ndcg10"] - a["ndcg10"], 4),
        }
        for a, b in zip(all_r0, all_r1)
    ]
    improved = sorted([d for d in diffs if d["delta"] > 0], key=lambda x: -x["delta"])[:5]
    degraded = sorted([d for d in diffs if d["delta"] < 0], key=lambda x: x["delta"])[:5]

    out = {
        "dev": [{k: v for k, v in r.items() if k not in ("top1_list", "per_item")} for r in dev_res],
        "selected_on_dev": best_dev["name"],
        "test": [
            {k: v for k, v in test_r0.items() if k not in ("top1_list", "per_item")},
            {k: v for k, v in test_r1.items() if k not in ("top1_list", "per_item")},
        ],
        "top1_positional_stability": stability,
        "improved_examples": improved,
        "degraded_examples": degraded,
    }
    (ROOT / "reports").mkdir(exist_ok=True)
    (ROOT / "reports" / "rerank.json").write_text(json.dumps(out, indent=2), encoding="utf-8")

    md = [
        "# NEXUS Match — Reranking Experiment Report (Phase 4)",
        "",
        "## Dev Split Selection (`n=15`)",
        "",
        "| Reranker | nDCG@5 | nDCG@10 (95% CI) | MRR | Recall@5 | p50 Latency (ms) |",
        "| :--- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for r in out["dev"]:
        md.append(f"| `{r['name']}` | {r['ndcg_5']} | {r['ndcg_10']} {r['ndcg_10_ci95']} | {r['mrr']} | {r['recall_5']} | {r['latency_p50_ms']} |")
    md += [
        "",
        f"**Selected on Dev:** `{out['selected_on_dev']}`",
        "",
        "## Held-Out Test Split (`n=15`)",
        "",
        "| Reranker | nDCG@5 | nDCG@10 (95% CI) | MRR | Recall@5 | p50 Latency (ms) |",
        "| :--- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for r in out["test"]:
        md.append(f"| `{r['name']}` | {r['ndcg_5']} | {r['ndcg_10']} {r['ndcg_10_ci95']} | {r['mrr']} | {r['recall_5']} | {r['latency_p50_ms']} |")
    md += [
        "",
        f"- **Top-1 Positional Stability (R0 vs R1):** {stability}",
        "",
        "## Examples Improved by Reranking",
        "",
    ]
    for ex in improved:
        md.append(f"- `{ex['title']}`: R0={ex['r0_ndcg10']} -> R1={ex['r1_ndcg10']} (delta={ex['delta']:+.4f})")
    md += ["", "## Examples Degraded by Reranking", ""]
    for ex in degraded:
        md.append(f"- `{ex['title']}`: R0={ex['r0_ndcg10']} -> R1={ex['r1_ndcg10']} (delta={ex['delta']:+.4f})")

    (ROOT.parent / "docs" / "rerank-report.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("Wrote reports/rerank.json and docs/rerank-report.md")


if __name__ == "__main__":
    asyncio.run(main_async())
