from __future__ import annotations

import ast
import operator
from typing import Any, Literal

from pydantic import Field

from app.agents.tools.base import BaseTool, StrictToolInput, ToolContext, ToolResult, truncate_summary
from app.config import get_settings
from app.rag.evidence import build_evidence_pack
from app.rag.pipeline import _build_problem_structure, _fetch_problem_row, _fetch_profile_details, match_run_manager
from app.retrieval.db_loader import get_pg_conn
from app.retrieval.documents import mask_pii_in_text
from app.retrieval.fusion import aggregate_profiles, build_problem_queries, rrf_fuse
from app.retrieval.indexer import index_manager

_OPS: dict[type, Any] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}


def _safe_eval_ast(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _safe_eval_ast(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return float(node.value)
    if isinstance(node, ast.BinOp) and type(node.op) in _OPS:
        left = _safe_eval_ast(node.left)
        right = _safe_eval_ast(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > 10:
            raise ValueError("Exponent too large")
        return float(_OPS[type(node.op)](left, right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _OPS:
        return float(_OPS[type(node.op)](_safe_eval_ast(node.operand)))
    raise ValueError("Unsupported arithmetic expression")


def _can_view_problem(problem_id: str, ctx: ToolContext) -> tuple[bool, dict[str, Any] | None]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.id, p.title, p.description, p.status::text, p.urgency::text,
                       p.visibility::text, p."submitterId", p.structured, p.geography,
                       d.slug AS domain_slug, d.name AS domain_name
                FROM problems p
                LEFT JOIN domains d ON d.id = p."domainId"
                WHERE p.id = %s
                """,
                (problem_id,),
            )
            row = cur.fetchone()
            if not row:
                return False, None
            d = dict(row)
            if ctx.role == "admin" or d["submitterId"] == ctx.user_id or d["visibility"] == "public":
                return True, d
            return False, None


def _is_problem_owner_or_admin(problem_id: str, ctx: ToolContext) -> tuple[bool, dict[str, Any] | None]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'SELECT id, title, description, status::text, urgency::text, "submitterId", structured FROM problems WHERE id = %s',
                (problem_id,),
            )
            row = cur.fetchone()
            if not row:
                return False, None
            d = dict(row)
            if ctx.role == "admin" or d["submitterId"] == ctx.user_id:
                return True, d
            return False, None


class SearchProfilesInput(StrictToolInput):
    problem_id: str | None = None
    query: str | None = None
    filters: dict[str, Any] = Field(default_factory=dict)
    k: int = Field(default=5, ge=1, le=10)
    mode: Literal["hybrid", "semantic", "bm25"] = "hybrid"


class SearchProfilesTool(BaseTool):
    name = "search_profiles"
    description = "Search discoverable researchers and experts for a problem_id or query text. Use when finding candidates. Do not use for private contact details."
    input_model = SearchProfilesInput

    async def execute(self, ctx: ToolContext, args: SearchProfilesInput) -> ToolResult:  # type: ignore[override]
        queries: list[str] = []
        if args.problem_id:
            ok, prob = _can_view_problem(args.problem_id, ctx)
            if not ok or not prob:
                return ToolResult(ok=False, error_code="FORBIDDEN", error_message="Cannot access problem", summary_for_model="Error FORBIDDEN: problem inaccessible.")
            queries = build_problem_queries(prob)
        elif args.query:
            queries = [args.query[:600]]
        else:
            return ToolResult(ok=False, error_code="VALIDATION_ERROR", error_message="Provide problem_id or query", summary_for_model="Error VALIDATION_ERROR: provide problem_id or query.")

        store = index_manager.stores.get("profiles")
        bm25 = index_manager.bm25.get("profiles")
        if store is None or bm25 is None:
            index_manager.load_all()
            store = index_manager.stores.get("profiles")
            bm25 = index_manager.bm25.get("profiles")
        if store is None or bm25 is None:
            return ToolResult(ok=False, error_code="INDEX_UNAVAILABLE", error_message="Search index unavailable", summary_for_model="Error INDEX_UNAVAILABLE: search index not loaded.")

        flt = dict(args.filters)
        flt.setdefault("exclude_closed", True)
        rl: list[list[tuple[str, float, dict[str, Any], list[str]]]] = []
        sem_f: list[bool] = []
        settings = get_settings()

        for q in queries:
            if args.mode in ("hybrid", "semantic"):
                qv = index_manager.embedder.embed_query(q)
                vr = store.search(qv, k=40, flt=flt)
                rl.append([(h.chunk_id, h.score, h.metadata, []) for h in vr.hits])
                sem_f.append(True)
            if args.mode in ("hybrid", "bm25"):
                br = bm25.search(q, k=40, flt=flt)
                rl.append([(h.chunk_id, h.score, h.metadata, h.matched_terms) for h in br])
                sem_f.append(False)

        agg = aggregate_profiles(rrf_fuse(rl, k=settings.RRF_K, is_semantic=sem_f))[: args.k]
        p_details = _fetch_profile_details([(a.profile_id, a.profile_type) for a in agg])

        items: list[dict[str, Any]] = []
        lines: list[str] = []
        for a in agg:
            pd = p_details.get(a.profile_id)
            if not pd:
                continue
            ctx.seen_profile_ids.add(a.profile_id)
            skills = [s["name"] for s in (pd.get("profile_skills") or [])[:4]]
            title = pd.get("title") or pd.get("job_title") or ""
            inst = pd.get("institution_name") or ""
            avail = pd.get("availability") or "open"
            items.append(
                {
                    "profile_id": a.profile_id,
                    "profile_type": a.profile_type,
                    "display_name": pd.get("display_name"),
                    "title": title,
                    "institution": inst,
                    "availability": avail,
                    "top_skills": skills,
                    "score": round(a.score, 4),
                }
            )
            lines.append(
                f"- {pd.get('display_name')} (id={a.profile_id}, {a.profile_type}): {title} @ {inst} | avail={avail} | skills={', '.join(skills)} | score={a.score:.3f}"
            )

        summary, trunc = truncate_summary("\n".join(lines) if lines else "No matching discoverable profiles found.")
        return ToolResult(ok=True, data=items, truncated=trunc, summary_for_model=summary)


class GetProblemInput(StrictToolInput):
    problem_id: str


class GetProblemTool(BaseTool):
    name = "get_problem"
    description = "Get title, domain, urgency, structured fields, status, and text excerpt for a problem the user may view."
    input_model = GetProblemInput

    async def execute(self, ctx: ToolContext, args: GetProblemInput) -> ToolResult:  # type: ignore[override]
        ok, prob = _can_view_problem(args.problem_id, ctx)
        if not ok or not prob:
            return ToolResult(ok=False, error_code="FORBIDDEN", error_message="Problem not accessible", summary_for_model="Error FORBIDDEN: problem not found or not accessible.")
        ctx.seen_problem_ids.add(args.problem_id)
        excerpt, _ = mask_pii_in_text(str(prob.get("description", ""))[:600])
        data = {
            "id": prob["id"],
            "title": prob["title"],
            "domain": prob.get("domain_name"),
            "status": prob["status"],
            "urgency": prob["urgency"],
            "structured": prob.get("structured"),
            "excerpt": excerpt,
        }
        summary, trunc = truncate_summary(
            f"Problem {prob['id']}: {prob['title']} | domain={prob.get('domain_name')} | urgency={prob['urgency']} | status={prob['status']}\nExcerpt: {excerpt}"
        )
        return ToolResult(ok=True, data=data, truncated=trunc, summary_for_model=summary)


class GetProfileInput(StrictToolInput):
    profile_id: str
    profile_type: Literal["researcher", "expert"] = "researcher"


class GetProfileTool(BaseTool):
    name = "get_profile"
    description = "Get public summary of a discoverable profile (title, institution, skills, 3 publications, 2 projects, availability). Never returns private contact info."
    input_model = GetProfileInput

    async def execute(self, ctx: ToolContext, args: GetProfileInput) -> ToolResult:  # type: ignore[override]
        p_details = _fetch_profile_details([(args.profile_id, args.profile_type)])
        pd = p_details.get(args.profile_id)
        if not pd:
            return ToolResult(ok=False, error_code="NOT_FOUND", error_message="Profile not found or not discoverable", summary_for_model="Error NOT_FOUND: profile not found or not discoverable.")
        ctx.seen_profile_ids.add(args.profile_id)

        pubs, projs = [], []
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                if args.profile_type == "researcher":
                    cur.execute(
                        'SELECT title, year FROM publications WHERE "researcherId" = %s ORDER BY year DESC LIMIT 3',
                        (args.profile_id,),
                    )
                    pubs = [dict(r) for r in cur.fetchall()]
                cur.execute(
                    'SELECT title, status::text FROM projects WHERE "leadProfileId" = %s LIMIT 2',
                    (args.profile_id,),
                )
                projs = [dict(r) for r in cur.fetchall()]

        data = {
            "profile_id": args.profile_id,
            "profile_type": args.profile_type,
            "display_name": pd.get("display_name"),
            "title": pd.get("title") or pd.get("job_title"),
            "institution": pd.get("institution_name"),
            "availability": pd.get("availability"),
            "languages": pd.get("languages") or [],
            "skills": pd.get("profile_skills") or [],
            "publications": pubs,
            "projects": projs,
        }
        pub_str = "; ".join(f"{p['title']} ({p.get('year')})" for p in pubs) or "none"
        proj_str = "; ".join(p["title"] for p in projs) or "none"
        summary, trunc = truncate_summary(
            f"{pd.get('display_name')} ({args.profile_type}, id={args.profile_id}): {data['title']} @ {data['institution']} | avail={data['availability']}\nPubs: {pub_str}\nProjects: {proj_str}"
        )
        return ToolResult(ok=True, data=data, truncated=trunc, summary_for_model=summary)


class GetMatchExplanationInput(StrictToolInput):
    problem_id: str
    profile_id: str


class GetMatchExplanationTool(BaseTool):
    name = "get_match_explanation"
    description = "Get the verified Phase 4 match score breakdown and claims for a (problem_id, profile_id) pair."
    input_model = GetMatchExplanationInput

    async def execute(self, ctx: ToolContext, args: GetMatchExplanationInput) -> ToolResult:  # type: ignore[override]
        ok, _ = _is_problem_owner_or_admin(args.problem_id, ctx)
        if not ok:
            return ToolResult(ok=False, error_code="FORBIDDEN", error_message="Only problem owner or admin can view match explanations", summary_for_model="Error FORBIDDEN: cannot view matches for this problem.")

        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, score, "scoreBreakdown", rationale, "explanationStatus"::text, status::text, "profileType"::text
                    FROM matches
                    WHERE "problemId" = %s AND "profileId" = %s
                    """,
                    (args.problem_id, args.profile_id),
                )
                row = cur.fetchone()
                if not row:
                    return ToolResult(ok=False, error_code="NOT_FOUND", error_message="Match not found; run_matching first", summary_for_model="Error NOT_FOUND: no match stored for this pair yet. Run run_matching first.")
                d = dict(row)

        pdet = _fetch_profile_details([(args.profile_id, d["profileType"])])
        if args.profile_id not in pdet:
            return ToolResult(ok=False, error_code="NOT_FOUND", error_message="Profile not discoverable", summary_for_model="Error NOT_FOUND: profile is not discoverable.")

        ctx.seen_profile_ids.add(args.profile_id)
        rat = d.get("rationale") or {}
        claims = [c.get("text") for c in (rat.get("claims") or [])]
        summary, trunc = truncate_summary(
            f"Match {args.profile_id}: score={d['score']:.2f}, status={d['explanationStatus']}, summary={rat.get('fit_summary', 'N/A')}, claims={claims}"
        )
        return ToolResult(ok=True, data=d, truncated=trunc, summary_for_model=summary)


class RunMatchingInput(StrictToolInput):
    problem_id: str
    k: int = Field(default=5, ge=1, le=10)


class RunMatchingTool(BaseTool):
    name = "run_matching"
    description = "Run or return fresh Phase 4 matching results for the owner's problem. Rate-limited."
    input_model = RunMatchingInput
    timeout_s: float = 20.0

    async def execute(self, ctx: ToolContext, args: RunMatchingInput) -> ToolResult:  # type: ignore[override]
        ok, _ = _is_problem_owner_or_admin(args.problem_id, ctx)
        if not ok:
            return ToolResult(ok=False, error_code="FORBIDDEN", error_message="Only problem owner or admin can run matching", summary_for_model="Error FORBIDDEN: not problem owner.")

        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT m."profileId", m."profileType"::text, m.score, m."explanationStatus"::text, m.rationale
                    FROM matches m
                    WHERE m."problemId" = %s AND m.status != 'expired'
                    ORDER BY m.score DESC LIMIT %s
                    """,
                    (args.problem_id, args.k),
                )
                existing = [dict(r) for r in cur.fetchall()]

        if not existing:
            run_id = match_run_manager.start_run(
                problem_id=args.problem_id,
                requested_by=ctx.user_id,
                k=args.k,
            )
            return ToolResult(
                ok=True,
                data={"run_id": run_id, "status": "queued"},
                summary_for_model=f"Started matching run {run_id} for problem {args.problem_id}.",
            )

        for r in existing:
            ctx.seen_profile_ids.add(r["profileId"])
        lines = [f"- {r['profileId']} ({r['profileType']}): score={r['score']:.2f}, status={r['explanationStatus']}" for r in existing]
        summary, trunc = truncate_summary("\n".join(lines))
        return ToolResult(ok=True, data={"matches": existing}, truncated=trunc, summary_for_model=summary)


class CheckAvailabilityInput(StrictToolInput):
    profile_id: str
    profile_type: Literal["researcher", "expert"] = "researcher"
    weeks: int = Field(default=3, ge=1, le=52)


class CheckAvailabilityTool(BaseTool):
    name = "check_availability"
    description = "Check capacity status (open/limited/closed) and active team commitments for a discoverable profile."
    input_model = CheckAvailabilityInput

    async def execute(self, ctx: ToolContext, args: CheckAvailabilityInput) -> ToolResult:  # type: ignore[override]
        p_details = _fetch_profile_details([(args.profile_id, args.profile_type)])
        pd = p_details.get(args.profile_id)
        if not pd:
            return ToolResult(ok=False, error_code="NOT_FOUND", error_message="Profile not discoverable", summary_for_model="Error NOT_FOUND: profile not found or not discoverable.")
        ctx.seen_profile_ids.add(args.profile_id)

        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    'SELECT COUNT(*) AS cnt FROM team_members WHERE "profileId" = %s AND status IN (\'invited\', \'accepted\')',
                    (args.profile_id,),
                )
                cnt_row = cur.fetchone()
                commitments = int(cnt_row["cnt"]) if cnt_row else 0

        avail = pd.get("availability", "open")
        fit_for_window = avail == "open" or (avail == "limited" and commitments < 2)
        data = {
            "profile_id": args.profile_id,
            "availability": avail,
            "active_commitments": commitments,
            "requested_weeks": args.weeks,
            "can_engage": fit_for_window,
        }
        return ToolResult(
            ok=True,
            data=data,
            summary_for_model=f"Availability for {pd.get('display_name')} ({args.profile_id}): {avail}, active_commitments={commitments}, suitable_for_{args.weeks}_weeks={fit_for_window}.",
        )


class FindSimilarProblemsInput(StrictToolInput):
    problem_id: str
    k: int = Field(default=5, ge=1, le=5)


class FindSimilarProblemsTool(BaseTool):
    name = "find_similar_problems"
    description = "Find up to 5 similar public problems with status and domain summaries."
    input_model = FindSimilarProblemsInput

    async def execute(self, ctx: ToolContext, args: FindSimilarProblemsInput) -> ToolResult:  # type: ignore[override]
        ok, prob = _can_view_problem(args.problem_id, ctx)
        if not ok or not prob:
            return ToolResult(ok=False, error_code="FORBIDDEN", error_message="Problem not accessible", summary_for_model="Error FORBIDDEN: problem inaccessible.")

        p_store = index_manager.stores.get("problems")
        if p_store is None:
            index_manager.load_all()
            p_store = index_manager.stores.get("problems")
        if p_store is None:
            return ToolResult(ok=False, error_code="INDEX_UNAVAILABLE", error_message="Problems index unavailable", summary_for_model="Error INDEX_UNAVAILABLE.")

        qv = index_manager.embedder.embed_query(f"{prob['title']}. {prob.get('description', '')[:400]}")
        hits = p_store.search(qv, k=args.k + 2).hits
        sim_ids = [h.metadata.get("doc_id") for h in hits if h.metadata.get("doc_id") and h.metadata.get("doc_id") != args.problem_id][: args.k]
        if not sim_ids:
            return ToolResult(ok=True, data=[], summary_for_model="No similar public problems found.")

        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    'SELECT id, title, status::text, urgency::text FROM problems WHERE id = ANY(%s) AND visibility = \'public\'',
                    (sim_ids,),
                )
                rows = [dict(r) for r in cur.fetchall()]
        lines = [f"- {r['id']}: {r['title']} (status={r['status']}, urgency={r['urgency']})" for r in rows]
        summary, trunc = truncate_summary("\n".join(lines))
        return ToolResult(ok=True, data=rows, truncated=trunc, summary_for_model=summary)


class GetMatchHistoryInput(StrictToolInput):
    profile_id: str
    profile_type: Literal["researcher", "expert"] = "researcher"


class GetMatchHistoryTool(BaseTool):
    name = "get_match_history"
    description = "Get aggregate counts of past matches and accepted collaborations for a discoverable profile."
    input_model = GetMatchHistoryInput

    async def execute(self, ctx: ToolContext, args: GetMatchHistoryInput) -> ToolResult:  # type: ignore[override]
        p_details = _fetch_profile_details([(args.profile_id, args.profile_type)])
        if args.profile_id not in p_details:
            return ToolResult(ok=False, error_code="NOT_FOUND", error_message="Profile not discoverable", summary_for_model="Error NOT_FOUND: profile not discoverable.")

        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT COUNT(*) AS total_matches,
                           COUNT(*) FILTER (WHERE status = 'accepted') AS accepted_matches
                    FROM matches
                    WHERE "profileId" = %s AND "profileType" = %s::"ProfileType"
                    """,
                    (args.profile_id, args.profile_type),
                )
                row = dict(cur.fetchone() or {})
        return ToolResult(
            ok=True,
            data=row,
            summary_for_model=f"Match history aggregates for {args.profile_id}: total={row.get('total_matches', 0)}, accepted={row.get('accepted_matches', 0)}.",
        )


class SuggestBreakdownInput(StrictToolInput):
    problem_id: str


class SuggestBreakdownTool(BaseTool):
    name = "suggest_breakdown"
    description = "Return the Phase 2 sub-problem breakdown for a problem the user may view."
    input_model = SuggestBreakdownInput

    async def execute(self, ctx: ToolContext, args: SuggestBreakdownInput) -> ToolResult:  # type: ignore[override]
        ok, prob = _can_view_problem(args.problem_id, ctx)
        if not ok or not prob:
            return ToolResult(ok=False, error_code="FORBIDDEN", error_message="Problem not accessible", summary_for_model="Error FORBIDDEN.")
        ps, _ = _build_problem_structure(prob)
        skills = ps.get("required_skills") or []
        sub_problems = [
            {"id": f"sub_{i+1}", "focus": sk, "description": f"Address {sk} requirement for {prob['title']}"}
            for i, sk in enumerate(skills[:4])
        ] or [{"id": "sub_1", "focus": ps.get("domain") or "core", "description": prob["title"]}]
        return ToolResult(
            ok=True,
            data={"sub_problems": sub_problems},
            summary_for_model=f"Breakdown for {prob['title']}: " + "; ".join(f"{s['id']} ({s['focus']})" for s in sub_problems),
        )


class CompareCandidatesInput(StrictToolInput):
    problem_id: str
    profile_ids: list[str] = Field(min_length=2, max_length=4)


class CompareCandidatesTool(BaseTool):
    name = "compare_candidates"
    description = "Deterministic comparison table of 2 to 4 candidates using stored scores, skills, and availability."
    input_model = CompareCandidatesInput
    requires_seen_profile = True

    async def execute(self, ctx: ToolContext, args: CompareCandidatesInput) -> ToolResult:  # type: ignore[override]
        ok, _ = _is_problem_owner_or_admin(args.problem_id, ctx)
        if not ok:
            return ToolResult(ok=False, error_code="FORBIDDEN", error_message="Cannot compare matches for this problem", summary_for_model="Error FORBIDDEN.")

        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT "profileId", "profileType"::text, score, "scoreBreakdown"
                    FROM matches
                    WHERE "problemId" = %s AND "profileId" = ANY(%s)
                    """,
                    (args.problem_id, args.profile_ids),
                )
                m_map = {r["profileId"]: dict(r) for r in cur.fetchall()}

        p_details = _fetch_profile_details(
            [(pid, m_map.get(pid, {}).get("profileType", "researcher")) for pid in args.profile_ids]
        )
        rows = []
        lines = ["| Profile | Score | Fit | Availability | Skills |", "| :--- | ---: | :--- | :--- | :--- |"]
        for pid in args.profile_ids:
            pd = p_details.get(pid)
            if not pd:
                continue
            m = m_map.get(pid, {})
            sb = m.get("scoreBreakdown") or {}
            skills = ", ".join(s["name"] for s in (pd.get("profile_skills") or [])[:4])
            rows.append({"profile_id": pid, "display_name": pd.get("display_name"), "score": m.get("score", 0.0), "fit": sb.get("fit_label", "N/A"), "availability": pd.get("availability"), "skills": skills})
            lines.append(f"| {pd.get('display_name')} ({pid[:8]}) | {float(m.get('score', 0.0)):.2f} | {sb.get('fit_label', 'N/A')} | {pd.get('availability')} | {skills} |")

        summary, trunc = truncate_summary("\n".join(lines))
        return ToolResult(ok=True, data=rows, truncated=trunc, summary_for_model=summary)


class CalculateInput(StrictToolInput):
    expression: str = Field(min_length=1, max_length=120)


class CalculateTool(BaseTool):
    name = "calculate"
    description = "Evaluate a safe arithmetic expression (e.g. '3 * 40 * 1500') for budget or timeline estimates."
    input_model = CalculateInput

    async def execute(self, ctx: ToolContext, args: CalculateInput) -> ToolResult:  # type: ignore[override]
        try:
            tree = ast.parse(args.expression, mode="eval")
            val = _safe_eval_ast(tree)
            return ToolResult(ok=True, data={"result": val}, summary_for_model=f"{args.expression} = {val}")
        except Exception:
            return ToolResult(ok=False, error_code="INVALID_EXPRESSION", error_message="Invalid arithmetic expression", summary_for_model="Error INVALID_EXPRESSION.")


READ_TOOLS: tuple[type[BaseTool], ...] = (
    SearchProfilesTool,
    GetProblemTool,
    GetProfileTool,
    GetMatchExplanationTool,
    RunMatchingTool,
    CheckAvailabilityTool,
    FindSimilarProblemsTool,
    GetMatchHistoryTool,
    SuggestBreakdownTool,
    CompareCandidatesTool,
    CalculateTool,
)
