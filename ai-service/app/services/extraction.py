import copy
import hashlib
import json
import re
import time
import uuid
from collections import Counter
from datetime import datetime, timezone
from typing import Any

from pydantic import ValidationError

from app.config import get_settings
from app.core.text import basic_quality_flags, detect_language, detect_pii, normalize_text
from app.llm.base import LLMClient, LLMMessage
from app.llm.errors import LLMTimeout, LLMUnavailable
from app.llm.factory import get_llm_client
from app.llm.gemini import GeminiLLMClient
from app.llm.prompts.loader import get_prompt
from app.models.loader import load_all_models
from app.models.registry import registry
from app.schemas.problem import ProblemStructure, ProblemStructureCoT
from app.services.catalogue import catalogue, init_catalogue
from app.services.consistency import validate_semantic_consistency
from app.services.local_semantic_extractor import extract_with_local_embeddings
from app.services.taxonomy import TAXONOMY_VERSION

SCHEMA_VERSION = "2.0"
LOCAL_ENGINE_VERSION = "local_semantic_v4"

# 24-hour cache keyed by (text_hash, variant, model_id, schema_version, taxonomy_version, engine_version)
_EXTRACT_CACHE: dict[tuple[str, str, str, str, str, str], tuple[float, dict[str, Any]]] = {}
_CACHE_TTL_S = 24 * 60 * 60


def _strip_json_fences(raw: str) -> str:
    txt = raw.strip()
    m = re.search(r"```(?:json)?\s*(\{.*\})\s*```", txt, re.DOTALL)
    if m:
        return m.group(1)
    start = txt.find("{")
    end = txt.rfind("}")
    if start != -1 and end != -1 and end > start:
        return txt[start : end + 1]
    return txt


def normalize_skills_against_catalogue(skills: list[str]) -> tuple[list[str], list[dict[str, Any]]]:
    init_catalogue()
    settings = get_settings()
    model = registry.embedding_model
    if model is None or catalogue.skill_embeddings is None:
        return skills, [{"raw": s, "status": "unmatched", "similarity": 0.0} for s in skills]

    vecs = model.encode(skills, normalize_embeddings=True)
    sims = vecs @ catalogue.skill_embeddings.T  # [len(skills), len(cat)]

    normalized: list[str] = []
    seen: set[str] = set()
    matches: list[dict[str, Any]] = []

    for idx, raw_skill in enumerate(skills):
        row = sims[idx]
        best_i = int(row.argmax())
        best_sim = round(float(row[best_i]), 4)
        cat_skill = catalogue.skills[best_i]

        if best_sim >= settings.SKILL_MATCH_HIGH_THRESHOLD:
            canonical = cat_skill["name"].lower()
            matches.append(
                {
                    "raw": raw_skill,
                    "matched_skill_id": cat_skill["id"],
                    "canonical": cat_skill["name"],
                    "similarity": best_sim,
                    "band": "matched",
                }
            )
            val = canonical
        elif best_sim >= settings.SKILL_MATCH_LOW_THRESHOLD:
            matches.append(
                {
                    "raw": raw_skill,
                    "suggested_skill_id": cat_skill["id"],
                    "suggested_name": cat_skill["name"],
                    "similarity": best_sim,
                    "band": "suggested",
                }
            )
            val = raw_skill.lower()
        else:
            matches.append(
                {
                    "raw": raw_skill,
                    "similarity": best_sim,
                    "band": "unmatched",
                    "unmatched": True,
                }
            )
            val = raw_skill.lower()

        if val not in seen:
            seen.add(val)
            normalized.append(val)

    return normalized, matches


def _domain_sanity_check(text: str, llm_domain: str) -> tuple[bool, str | None, dict[str, float]]:
    init_catalogue()
    model = registry.embedding_model
    if model is None or catalogue.domain_embeddings is None:
        return False, None, {}

    tvec = model.encode([text], normalize_embeddings=True)[0]
    sims = tvec @ catalogue.domain_embeddings.T
    scores = {catalogue.domain_slugs[i]: round(float(sims[i]), 4) for i in range(len(catalogue.domain_slugs))}
    best_domain = max(scores, key=lambda k: scores[k])
    llm_score = scores.get(llm_domain, 0.0)
    disagree = (scores[best_domain] - llm_score) > 0.15 and best_domain != llm_domain
    return disagree, (best_domain if disagree else None), scores


def _sdg_sanity_check(text: str, sdg_tags: list[int]) -> tuple[list[int], list[int]]:
    init_catalogue()
    settings = get_settings()
    model = registry.embedding_model
    if model is None or catalogue.sdg_embeddings is None:
        return sdg_tags, []

    tvec = model.encode([text], normalize_embeddings=True)[0]
    sims = tvec @ catalogue.sdg_embeddings.T
    kept: list[int] = []
    dropped: list[int] = []
    for num in sdg_tags:
        idx = num - 1
        if 0 <= idx < len(sims) and float(sims[idx]) >= settings.SDG_MIN_SIMILARITY:
            kept.append(num)
        else:
            dropped.append(num)
    if not kept and sdg_tags:
        kept = [sdg_tags[0]]
        dropped = sdg_tags[1:]
    return kept, dropped


def _degraded_structure(reason: str, error_code: str = "EXTRACTION_FAILED") -> tuple[ProblemStructure, str]:
    return (
        ProblemStructure(
            title_suggestion="Challenge Needs More Detail",
            domain="public-safety",
            secondary_domains=[],
            subdomain="General Community Challenge",
            sdg_tags=[11],
            required_skills=["stakeholder engagement", "survey design", "policy analysis"],
            stakeholders=[],
            affected_population=None,
            geography=None,
            urgency="medium",
            urgency_reason="Insufficient detail provided to assess urgency reliably.",
            desired_outcome=None,
            needs_clarification=True,
            clarification_questions=[
                "Who is affected by this problem and where is it located?",
                "What specific outcome or technical support are you seeking?",
            ],
            is_in_scope=True,
            out_of_scope_reason=None,
            confidence=0.0,
        ),
        error_code if reason != "too_short" else "TOO_SHORT",
    )


async def _validate_or_repair(
    llm: LLMClient,
    raw_text: str,
    schema_cls: type[ProblemStructure],
    schema_dict: dict[str, Any],
    temperature: float,
    seed: int | None,
) -> tuple[ProblemStructure | None, bool, int, int, int]:
    """Return (parsed_model, repaired, extra_prompt_toks, extra_comp_toks, extra_lat_ms)."""
    try:
        data = json.loads(_strip_json_fences(raw_text))
        return schema_cls.model_validate(data), False, 0, 0, 0
    except (json.JSONDecodeError, ValidationError) as err:
        repair_msg = [
            LLMMessage(
                role="system",
                content="You fix invalid JSON outputs. Output ONLY a corrected valid JSON object matching the schema.",
            ),
            LLMMessage(
                role="user",
                content=f"Validation errors:\n{str(err)[:600]}\n\nInvalid JSON:\n{raw_text[:1500]}\n\nReturn corrected JSON only.",
            ),
        ]
        res = await llm.generate(
            repair_msg,
            temperature=temperature,
            max_tokens=800,
            json_schema=schema_dict,
            seed=seed,
        )
        try:
            data2 = json.loads(_strip_json_fences(res.text))
            return (
                schema_cls.model_validate(data2),
                True,
                res.prompt_tokens,
                res.completion_tokens,
                res.latency_ms,
            )
        except (json.JSONDecodeError, ValidationError):
            return None, True, res.prompt_tokens, res.completion_tokens, res.latency_ms


async def _run_single_variant(
    norm_text: str,
    variant: str,
    llm: LLMClient,
    seed: int | None,
    temperature: float = 0.0,
) -> dict[str, Any]:
    if variant == "cot_twostep":
        p1 = get_prompt("extract_v1_cot_twostep_reason")
        r1 = await llm.generate(p1.render(problem_text=norm_text), temperature=temperature, max_tokens=300, seed=seed)
        p2 = get_prompt("extract_v1_cot_twostep_format")
        schema_dict = ProblemStructure.model_json_schema()
        r2 = await llm.generate(
            p2.render(problem_text=norm_text, reasoning=r1.text),
            temperature=temperature,
            max_tokens=800,
            json_schema=schema_dict,
            seed=seed,
        )
        parsed, repaired, ep, ec, el = await _validate_or_repair(
            llm, r2.text, ProblemStructure, schema_dict, temperature, seed
        )
        return {
            "parsed": parsed,
            "repaired": repaired,
            "prompt_version": p2.prompt_version,
            "model": r2.model,
            "prompt_tokens": r1.prompt_tokens + r2.prompt_tokens + ep,
            "completion_tokens": r1.completion_tokens + r2.completion_tokens + ec,
            "latency_ms": r1.latency_ms + r2.latency_ms + el,
            "scratchpad_len": len(r1.text),
        }

    prompt_name = {
        "zeroshot": "extract_v1_zeroshot",
        "fewshot": "extract_v1_fewshot",
        "cot": "extract_v1_cot",
        "reasoning": "extract_v2_reasoning",
    }.get(variant, "extract_v2_reasoning")

    tpl = get_prompt(prompt_name)
    schema_cls: type[ProblemStructure] = ProblemStructureCoT if variant in ("cot", "reasoning") else ProblemStructure
    schema_dict = schema_cls.model_json_schema()

    res = await llm.generate(
        tpl.render(problem_text=norm_text),
        temperature=temperature,
        max_tokens=900 if variant == "cot" else 800,
        json_schema=schema_dict,
        seed=seed,
    )
    parsed, repaired, ep, ec, el = await _validate_or_repair(
        llm, res.text, schema_cls, schema_dict, temperature, seed
    )
    scratchpad_len = 0
    if parsed is not None and isinstance(parsed, ProblemStructureCoT):
        scratchpad_len = len(parsed.scratchpad)
        # Strip scratchpad before returning to clients
        parsed = ProblemStructure(**parsed.model_dump(exclude={"scratchpad"}))

    return {
        "parsed": parsed,
        "repaired": repaired,
        "prompt_version": tpl.prompt_version,
        "model": res.model,
        "prompt_tokens": res.prompt_tokens + ep,
        "completion_tokens": res.completion_tokens + ec,
        "latency_ms": res.latency_ms + el,
        "scratchpad_len": scratchpad_len,
    }


async def extract_structure(
    text: str,
    variant: str = "auto",
    llm_client: LLMClient | None = None,
    seed: int | None = 42,
    use_cache: bool = True,
) -> dict[str, Any]:
    if not registry.loaded:
        load_all_models()

    chosen_variant = "fewshot" if variant == "auto" else variant
    norm = normalize_text(text)
    lang = detect_language(norm.normalized)
    pii = detect_pii(text)
    qflags = basic_quality_flags(text)
    flags = list(qflags.plain_messages)

    # Pre-check: skip LLM if < 8 words
    if len(norm.normalized.split()) < 8:
        degraded, err_code = _degraded_structure("too_short")
        return {
            "structure": degraded.model_dump(),
            "meta": {
                "variant": chosen_variant,
                "prompt_version": "precheck:too_short",
                "model": "none",
                "repaired": False,
                "latency_ms": 1,
                "tokens_in": 0,
                "tokens_out": 0,
                "flags": flags + ["too_short"],
                "error_code": err_code,
                "language": lang.model_dump(),
                "pii_count": len(pii),
                "skill_matches": [],
                "domain_disagreement": False,
                "alternative_domain": None,
            },
        }

    llm = llm_client or get_llm_client()
    text_hash = hashlib.sha256(norm.normalized.encode("utf-8")).hexdigest()
    model_id = getattr(llm, "model", "configured")
    analysis_id = str(uuid.uuid4())
    timestamp = datetime.now(timezone.utc).isoformat()
    cache_key = (text_hash, chosen_variant, model_id, SCHEMA_VERSION, TAXONOMY_VERSION, LOCAL_ENGINE_VERSION)

    if use_cache and cache_key in _EXTRACT_CACHE:
        ts, cached_val = _EXTRACT_CACHE[cache_key]
        if time.time() - ts < _CACHE_TTL_S:
            cloned = copy.deepcopy(cached_val)
            cloned["meta"]["analysis_id"] = analysis_id
            cloned["meta"]["timestamp"] = timestamp
            cloned["meta"]["cache_hit"] = True
            return cloned

    if chosen_variant == "selfconsistency":
        runs = [
            await _run_single_variant(norm.normalized, "cot", llm, seed=(seed or 42) + i, temperature=0.7)
            for i in range(3)
        ]
        valid_runs = [r for r in runs if r["parsed"] is not None]
        if not valid_runs:
            run_out = {**runs[0], "parsed": None}
        else:
            # Majority vote per field
            domains = Counter(r["parsed"].domain for r in valid_runs)
            urgencies = Counter(r["parsed"].urgency for r in valid_runs)
            skill_counts = Counter(s for r in valid_runs for s in r["parsed"].required_skills)
            sdg_counts = Counter(s for r in valid_runs for s in r["parsed"].sdg_tags)
            base_struct: ProblemStructure = valid_runs[0]["parsed"]
            voted_skills = [k for k, _ in skill_counts.most_common(6)]
            if len(voted_skills) < 3:
                voted_skills = base_struct.required_skills
            voted_sdgs = [k for k, _ in sdg_counts.most_common(3)] or base_struct.sdg_tags
            merged = base_struct.model_copy(
                update={
                    "domain": domains.most_common(1)[0][0],
                    "urgency": urgencies.most_common(1)[0][0],
                    "required_skills": voted_skills,
                    "sdg_tags": voted_sdgs,
                }
            )
            run_out = {
                "parsed": merged,
                "repaired": any(r["repaired"] for r in runs),
                "prompt_version": "extract_v1_selfconsistency:1.0",
                "model": runs[0]["model"],
                "prompt_tokens": sum(r["prompt_tokens"] for r in runs),
                "completion_tokens": sum(r["completion_tokens"] for r in runs),
                "latency_ms": sum(r["latency_ms"] for r in runs),
                "scratchpad_len": sum(r["scratchpad_len"] for r in runs),
            }
    else:
        try:
            run_out = await _run_single_variant(norm.normalized, chosen_variant, llm, seed=seed, temperature=0.0)
        except (LLMUnavailable, LLMTimeout):
            # Never silently fall back when Gemini or an explicit llm_client is configured
            if llm_client is not None or isinstance(llm, GeminiLLMClient):
                raise
            run_out = extract_with_local_embeddings(norm.normalized)
            flags.append("local_semantic_engine")

    error_code: str | None = None
    parsed: ProblemStructure | None = run_out["parsed"]
    if parsed is None:
        parsed, error_code = _degraded_structure("extraction_failed")

    # Post-processing: skills, domain sanity check, SDG sanity check
    norm_skills, skill_matches = normalize_skills_against_catalogue(parsed.required_skills)
    disagree, alt_domain, _domain_scores = _domain_sanity_check(norm.normalized, parsed.domain)
    kept_sdgs, dropped_sdgs = _sdg_sanity_check(norm.normalized, parsed.sdg_tags)

    final_struct = parsed.model_copy(
        update={
            "required_skills": norm_skills if len(norm_skills) >= 3 else parsed.required_skills,
            "sdg_tags": kept_sdgs,
        }
    )
    extended_meta = dict(run_out.get("extended") or {})
    final_struct, extended_meta = validate_semantic_consistency(norm.normalized, final_struct, extended_meta)

    result = {
        "structure": final_struct.model_dump(),
        "meta": {
            "schema_version": SCHEMA_VERSION,
            "taxonomy_version": TAXONOMY_VERSION,
            "analysis_id": analysis_id,
            "input_sha256": text_hash,
            "timestamp": timestamp,
            "cache_hit": False,
            "variant": chosen_variant,
            "prompt_version": run_out["prompt_version"],
            "model": run_out["model"],
            "repaired": run_out["repaired"],
            "latency_ms": run_out["latency_ms"],
            "tokens_in": run_out["prompt_tokens"],
            "tokens_out": run_out["completion_tokens"],
            "scratchpad_len": run_out["scratchpad_len"],
            "flags": list(flags),
            "error_code": error_code,
            "language": lang.model_dump(),
            "pii_count": len(pii),
            "skill_matches": skill_matches,
            "domain_disagreement": disagree,
            "alternative_domain": alt_domain,
            "dropped_sdgs": dropped_sdgs,
            **extended_meta,
        },
    }

    if use_cache and error_code is None:
        _EXTRACT_CACHE[cache_key] = (time.time(), copy.deepcopy(result))

    return result
