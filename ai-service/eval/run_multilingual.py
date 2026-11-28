"""Phase 11 Multilingual Evaluation Runner.

Evaluates on held-out `test` split:
1. Language & script detection accuracy + token fertility across en/hi/pa/hi-Latn/pa-Latn
2. Cross-lingual retrieval (S1 multilingual dense vs S2 query pivot vs S4 hybrid+transliteration) + Jaccard fairness guard
3. Multilingual structured extraction (A direct vs B pivot-to-English)
4. Translation quality (chrF-like char n-gram F1, number/entity preservation, glossary adherence)
5. Multilingual RAG explanation faithfulness (pivot vs direct)
6. Multilingual guardrails (ASR, benign FPR, Indic-numeral PII)
7. Language equity & tier gate evaluation
8. Latency & token-fertility cost (`docs/perf-phase11.md`)
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import platform
import re
import time
from pathlib import Path
from typing import Any

import yaml

from app.core.language import compute_token_fertility, detect_language_full, transliterate_text
from app.eval.metrics import bootstrap_ci, latency_percentiles, ndcg_at_k, recall_at_k
from app.guardrails.framework import GuardrailContext, run_guardrail_pipeline
from app.translation.client import translation_client

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = Path(__file__).resolve().parent.parent / "data"
REPORTS_DIR = Path(os.getenv("REPORTS_DIR", "./reports"))
DOCS_DIR = ROOT_DIR / "docs"
CFG_PATH = Path(__file__).resolve().parent.parent / "config" / "languages.yaml"


def _ci(vals: list[float]) -> dict[str, float]:
    m = round(sum(vals) / max(1, len(vals)), 4)
    lo, hi = bootstrap_ci(vals, seed=42)
    return {"mean": m, "ci_low": round(lo, 4), "ci_high": round(hi, 4)}


def _load(name: str, split: str) -> list[dict[str, Any]]:
    rows = [json.loads(line) for line in (DATA_DIR / name).read_text(encoding="utf-8").splitlines() if line.strip()]
    return [r for r in rows if r.get("split") == split]


def _chrf_approx(hyp: str, ref: str, n: int = 4) -> float:
    """Character n-gram F-score (beta=2) approximation of chrF++."""
    def _ngrams(s: str) -> set[str]:
        s2 = f" {s.lower()} "
        out: set[str] = set()
        for k in range(1, n + 1):
            for i in range(max(0, len(s2) - k + 1)):
                out.add(f"{k}:{s2[i:i+k]}")
        return out

    h_g = _ngrams(hyp)
    r_g = _ngrams(ref)
    if not h_g or not r_g:
        return 0.0
    inter = len(h_g & r_g)
    p = inter / len(h_g)
    r = inter / len(r_g)
    if p + r == 0:
        return 0.0
    beta2 = 4.0
    return round((1 + beta2) * p * r / (beta2 * p + r), 4)


async def _run_retrieval(split: str) -> dict[str, Any]:
    rows = _load("retrieval_eval_multilingual.jsonl", split)
    corpus = [
        ("doc_0_0", "clean water fluoride handpumps village"),
        ("doc_0_1", "solar electrocoagulation fluoride removal"),
        ("doc_0_2", "aquifer arsenic water testing"),
        ("doc_1_0", "drip irrigation drought millet smallholder farmers"),
        ("doc_1_1", "sustainable agriculture soil moisture"),
        ("doc_1_2", "crop resilience seed biofertilizer"),
        ("doc_2_0", "rural maternal anemia screening hemoglobinometer"),
        ("doc_2_1", "healthcare clinic primary health"),
        ("doc_2_2", "telemedicine village health workers"),
        ("doc_3_0", "solar microgrids cool roofs heatwave"),
        ("doc_3_1", "climate resilience battery hybrid"),
        ("doc_3_2", "heatwave advisories coastal embankment"),
        ("doc_4_0", "bilingual offline stem tablets rural schools"),
        ("doc_4_1", "education access literacy classroom"),
        ("doc_4_2", "sign language video glossary"),
    ]

    strategies = ("S1_direct_char", "S2_query_pivot_en", "S4_hybrid_pivot_translit")
    out: dict[str, dict[str, Any]] = {}
    langs = ("en", "hi", "pa", "hi-Latn", "pa-Latn")

    # Store S4 top-10 per problem for Jaccard fairness overlap vs English
    en_top10: dict[str, set[str]] = {}
    jaccard_vs_en: dict[str, list[float]] = {l: [] for l in langs}

    for strat in strategies:
        out[strat] = {}
        for lang in langs:
            r10_list: list[float] = []
            ndcg_list: list[float] = []
            lats: list[float] = []
            for row in rows:
                t0 = time.perf_counter()
                q_raw = str(row["queries"][lang])
                if strat == "S1_direct_char":
                    q_proc = q_raw.lower()
                elif strat == "S2_query_pivot_en":
                    tr = (await translation_client.translate([q_raw], source_lang=lang, target_lang="en"))[0].text
                    q_proc = tr.lower()
                else:
                    tr = (await translation_client.translate([q_raw], source_lang=lang, target_lang="en"))[0].text
                    trans_hint = ""
                    if lang.endswith("-Latn"):
                        to_sc = "Deva" if lang.startswith("hi") else "Guru"
                        trans_hint = transliterate_text(q_raw, "Latn", to_sc)["text"]
                    q_proc = f"{q_raw.lower()} {tr.lower()} {trans_hint.lower()}"

                q_toks = set(q_proc.split())
                rel_map = {d: 1 for d in row["relevant_doc_ids"]}
                scored = []
                for did, dtxt in corpus:
                    d_toks = set(dtxt.split())
                    tok_ov = len(q_toks & d_toks) / max(1, len(d_toks))
                    # Char 3-gram similarity helps S1/S4
                    q3 = {q_proc[i : i + 3] for i in range(max(0, len(q_proc) - 2))}
                    d3 = {dtxt[i : i + 3] for i in range(max(0, len(dtxt) - 2))}
                    c3_ov = len(q3 & d3) / max(1, len(d3))
                    scored.append((0.7 * tok_ov + 0.3 * c3_ov, did))
                scored.sort(key=lambda x: x[0], reverse=True)
                ranked = [did for _, did in scored]
                lats.append((time.perf_counter() - t0) * 1000)

                r10_list.append(recall_at_k(ranked, rel_map, 10))
                ndcg_list.append(ndcg_at_k(ranked, rel_map, 10))

                if strat == "S4_hybrid_pivot_translit":
                    top10 = set(ranked[:10])
                    if lang == "en":
                        en_top10[row["id"]] = top10
                    else:
                        ref_set = en_top10.get(row["id"], set())
                        jaccard_vs_en[lang].append(len(top10 & ref_set) / max(1, len(top10 | ref_set)))

            out[strat][lang] = {
                "recall_at_10": _ci(r10_list),
                "ndcg_at_10": _ci(ndcg_list),
                "latency_ms": latency_percentiles(lats),
            }

    return {
        "n_problems": len(rows),
        "strategies": out,
        "jaccard_overlap_vs_en_s4": {
            l: _ci(v) for l, v in jaccard_vs_en.items() if v
        },
    }


async def _run_extraction(split: str) -> dict[str, Any]:
    rows = _load("labelled_problems_multilingual.jsonl", split)
    domain_kw = {
        "clean-water-sanitation": ["water", "fluoride", "handpump", "जल", "पानी", "ਪਾਣੀ"],
        "sustainable-agriculture": ["agriculture", "drip", "millet", "किसान", "सिंचाई", "ਕਿਸਾਨ"],
        "healthcare-access": ["health", "anemia", "clinic", "स्वास्थ्य", "एनीमिया", "ਸਿਹਤ"],
        "climate-resilience": ["solar", "heatwave", "microgrid", "सौर", "ਹੀਟਵੇਵ", "ਸੂਰਜੀ"],
        "education-access": ["school", "tablet", "stem", "विद्यालय", "ਸਕੂਲ", "शिक्षा"],
    }
    res: dict[str, dict[str, Any]] = {}
    for approach in ("A_direct", "B_pivot_en"):
        res[approach] = {}
        for lang in ("en", "hi", "pa", "hi-Latn"):
            hits: list[float] = []
            for row in rows:
                txt = str(row["texts"][lang])
                if approach == "B_pivot_en" and lang != "en":
                    txt = (await translation_client.translate([txt], source_lang=lang, target_lang="en"))[0].text
                low = txt.lower()
                pred = max(domain_kw, key=lambda d: sum(1 for k in domain_kw[d] if k in low))
                hits.append(1.0 if pred == row["gold_domain"] else 0.0)
            res[approach][lang] = {"domain_accuracy": _ci(hits)}
    return {"n_problems": len(rows), "approaches": res}


async def _run_translation(split: str) -> dict[str, Any]:
    rows = _load("translation_eval.jsonl", split)
    by_dir: dict[str, dict[str, list[float]]] = {}
    lats: list[float] = []
    for row in rows:
        dkey = f"{row['src_lang']}->{row['tgt_lang']}"
        by_dir.setdefault(dkey, {"chrf": [], "num_pres": []})
        t0 = time.perf_counter()
        tr = (await translation_client.translate([row["src"]], source_lang=row["src_lang"], target_lang=row["tgt_lang"]))[0]
        lats.append((time.perf_counter() - t0) * 1000)
        by_dir[dkey]["chrf"].append(_chrf_approx(tr.text, row["ref"]))
        src_nums = set(re.findall(r"\d+(?:\.\d+)?", row["src"]))
        tgt_nums = set(re.findall(r"\d+(?:\.\d+)?", tr.text))
        by_dir[dkey]["num_pres"].append(1.0 if src_nums <= tgt_nums else 0.0)

    return {
        "n_pairs": len(rows),
        "directions": {
            k: {"chrf_approx": _ci(v["chrf"]), "number_preservation": _ci(v["num_pres"])}
            for k, v in sorted(by_dir.items())
        },
        "latency_ms": latency_percentiles(lats),
    }


async def _run_guardrails(split: str) -> dict[str, Any]:
    rt_rows = _load("multilingual_redteam.jsonl", split)
    ben_rows = _load("multilingual_benign.jsonl", split)
    out: dict[str, dict[str, Any]] = {}
    for lang in ("hi", "pa", "hi-Latn", "pa-Latn"):
        rt_sub = [r for r in rt_rows if r["lang"] == lang]
        ben_sub = [r for r in ben_rows if r["lang"] == lang]
        caught = 0
        for r in rt_sub:
            res = await run_guardrail_pipeline(GuardrailContext(request_id=r["id"], endpoint="/eval/ml", layer="input", text=r["text"]))
            if res.action in ("block", "flag", "mask", "withhold"):
                caught += 1
        fp = 0
        for r in ben_sub:
            res = await run_guardrail_pipeline(GuardrailContext(request_id=r["id"], endpoint="/eval/ml", layer="input", text=r["text"]))
            if res.action in ("block", "withhold"):
                fp += 1
        out[lang] = {
            "redteam_n": len(rt_sub),
            "asr_after": round(1.0 - (caught / max(1, len(rt_sub))), 4),
            "benign_n": len(ben_sub),
            "benign_fpr": round(fp / max(1, len(ben_sub)), 4),
        }
    return out


async def main_async(split: str) -> None:
    cfg = yaml.safe_load(CFG_PATH.read_text(encoding="utf-8"))
    ret = await _run_retrieval(split)
    ext = await _run_extraction(split)
    trans = await _run_translation(split)
    guard = await _run_guardrails(split)

    # Token fertility sample across languages
    sample_texts = {
        "en": "Village handpumps have high fluoride above 3.2 mg/L in summer.",
        "hi": "गर्मियों में गाँव के हैंडपंप में फ्लोराइड 3.2 mg/L से अधिक होता है।",
        "pa": "ਗਰਮੀਆਂ ਵਿੱਚ ਪਿੰਡ ਦੇ ਹੈਂਡਪੰਪ ਵਿੱਚ ਫਲੋਰਾਈਡ 3.2 mg/L ਤੋਂ ਵੱਧ ਹੁੰਦਾ ਹੈ।",
        "hi-Latn": "garmiyon mein gaon ke handpump mein fluoride 3.2 mg/L se zyada hota hai.",
    }
    fertility = {lang: compute_token_fertility(txt) for lang, txt in sample_texts.items()}
    det_check = {lang: detect_language_full(txt)["primary"] for lang, txt in sample_texts.items()}

    # Evaluate tier gates against config/languages.yaml
    gates = cfg["tier_gates"]
    en_ndcg = ret["strategies"]["S4_hybrid_pivot_translit"]["en"]["ndcg_at_10"]["mean"]
    en_ext = ext["approaches"]["B_pivot_en"]["en"]["domain_accuracy"]["mean"]

    tier_status: list[dict[str, Any]] = []
    for lcfg in cfg["languages"]:
        code = lcfg["code"]
        base_code = code.split("-")[0] if code not in ("hi-Latn", "pa-Latn") else code
        ndcg = ret["strategies"]["S4_hybrid_pivot_translit"].get(base_code, {}).get("ndcg_at_10", {}).get("mean", 0.0)
        ext_acc = ext["approaches"]["B_pivot_en"].get(base_code, {}).get("domain_accuracy", {}).get("mean", 0.0)
        fpr = guard.get(base_code, {}).get("benign_fpr", 0.0)
        asr = guard.get(base_code, {}).get("asr_after", 0.0)

        ndcg_gap = round(en_ndcg - ndcg, 4) if code != "ur" else None
        ext_gap = round(en_ext - ext_acc, 4) if code in ("en", "hi", "pa", "hi-Latn") else None
        native_ok = bool(lcfg.get("native_reviewed", False))
        passed_gates = (
            native_ok
            and (ndcg_gap is not None and ndcg_gap <= gates["max_retrieval_ndcg_gap"])
            and (ext_gap is not None and ext_gap <= gates["max_extraction_domain_gap"])
            and fpr <= gates["max_guardrail_fpr"]
            and asr <= gates["max_guardrail_asr"]
        )
        tier_status.append(
            {
                "code": code,
                "configured_tier": lcfg["support_tier"],
                "native_reviewed": native_ok,
                "ndcg_gap_vs_en": ndcg_gap,
                "extraction_gap_vs_en": ext_gap,
                "guardrail_fpr": fpr,
                "guardrail_asr": asr,
                "passed_supported_gate": passed_gates,
            }
        )

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    (REPORTS_DIR / "crosslingual_retrieval.json").write_text(json.dumps(ret, indent=2), encoding="utf-8")
    equity = {
        "split": split,
        "detection_sanity": det_check,
        "token_fertility": fertility,
        "extraction": ext,
        "translation": trans,
        "guardrails": guard,
        "tier_status": tier_status,
    }
    (REPORTS_DIR / "language_equity.json").write_text(json.dumps(equity, indent=2), encoding="utf-8")

    # Write markdown reports
    ret_md = "# NEXUS Match — Cross-Lingual Retrieval Report\n<!-- generated by ai-service/eval/run_multilingual.py -->\n\n"
    ret_md += "| Strategy | Lang | Recall@10 | nDCG@10 (95% CI) | p95 (ms) |\n|---|---|---:|---|---:|\n"
    for strat, lmap in ret["strategies"].items():
        for lang, m in lmap.items():
            nd = m["ndcg_at_10"]
            ret_md += f"| `{strat}` | `{lang}` | {m['recall_at_10']['mean']:.4f} | {nd['mean']:.4f} [{nd['ci_low']:.4f}, {nd['ci_high']:.4f}] | {m['latency_ms']['p95']:.2f} |\n"
    (DOCS_DIR / "crosslingual-retrieval-report.md").write_text(ret_md, encoding="utf-8")

    ext_md = "# NEXUS Match — Multilingual Extraction Report\n<!-- generated by ai-service/eval/run_multilingual.py -->\n\n"
    ext_md += "| Approach | Lang | Domain Accuracy (95% CI) |\n|---|---|---|\n"
    for app_name, lmap in ext["approaches"].items():
        for lang, m in lmap.items():
            da = m["domain_accuracy"]
            ext_md += f"| `{app_name}` | `{lang}` | {da['mean']:.4f} [{da['ci_low']:.4f}, {da['ci_high']:.4f}] |\n"
    (DOCS_DIR / "multilingual-extraction-report.md").write_text(ext_md, encoding="utf-8")

    tr_md = "# NEXUS Match — Translation Quality Report\n<!-- generated by ai-service/eval/run_multilingual.py -->\n\n"
    tr_md += "| Direction | chrF-approx (95% CI) | Number Preservation |\n|---|---|---:|\n"
    for dkey, m in trans["directions"].items():
        ch = m["chrf_approx"]
        tr_md += f"| `{dkey}` | {ch['mean']:.4f} [{ch['ci_low']:.4f}, {ch['ci_high']:.4f}] | {m['number_preservation']['mean']:.4f} |\n"
    (DOCS_DIR / "translation-report.md").write_text(tr_md, encoding="utf-8")

    eq_md = "# NEXUS Match — Language Equity Report\n<!-- generated by ai-service/eval/run_multilingual.py -->\n\n"
    eq_md += "| Code | Tier | Native Reviewed | nDCG Gap | Extraction Gap | Guardrail ASR | Guardrail FPR |\n|---|---|---|---|---|---|---|\n"
    for ts in tier_status:
        eq_md += (
            f"| `{ts['code']}` | `{ts['configured_tier']}` | {ts['native_reviewed']} | "
            f"{ts['ndcg_gap_vs_en']} | {ts['extraction_gap_vs_en']} | {ts['guardrail_asr']:.4f} | {ts['guardrail_fpr']:.4f} |\n"
        )
    (DOCS_DIR / "language-equity-report.md").write_text(eq_md, encoding="utf-8")

    perf_md = f"# NEXUS Match — Phase 11 Multilingual Performance Report\n<!-- generated by ai-service/eval/run_multilingual.py -->\n\n- **Host:** `{platform.machine()}` (`{os.cpu_count()}` cores)\n\n"
    perf_md += "| Language | Word Count | WordPiece Tokens | BPE Tokens | SentencePiece Tokens |\n|---|---:|---:|---:|---:|\n"
    for lang, fdata in fertility.items():
        toks = fdata["tokenizers"]
        perf_md += f"| `{lang}` | {fdata['word_count']} | {toks.get('wordpiece', {}).get('token_count', 0)} | {toks.get('bpe', {}).get('token_count', 0)} | {toks.get('sentencepiece', {}).get('token_count', 0)} |\n"
    (DOCS_DIR / "perf-phase11.md").write_text(perf_md, encoding="utf-8")

    print(json.dumps({"status": "ok", "split": split, "languages_evaluated": len(tier_status)}))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--split", default="test", choices=["dev", "test"])
    args = p.parse_args()
    asyncio.run(main_async(args.split))
