# Architectural Decision Records (ADR) — NEXUS Match

## ADR-001: Google Gemini Developer API (`google-genai`) for Challenge Structuring
- **Date:** 2026-11-29
- **Decision:** Use the official `google-genai` Python SDK with `GEMINI_MODEL=gemini-3.1-flash-lite` on the free tier, with no paid fallback or mock replacement.
- **Rationale:** Local Ollama was unavailable on the host; `gemini-3.1-flash-lite` provides genuine domain-agnostic reasoning and structured JSON output (`response_json_schema`) at zero cost.
- **Consequences:** Subject to free-tier RPM/RPD quotas; bounded 3-attempt exponential backoff + `Retry-After` handling prevents runaway retries.

## ADR-002: OpenAlex as Primary Scholarly Data Provider
- **Date:** 2026-11-29
- **Decision:** Use OpenAlex (`https://api.openalex.org/`) as the primary source for works, authors, and institutional affiliations.
- **Rationale:** CC0-1.0 open metadata, rich topic/concept tagging, inverted-index abstracts, ROR/ORCID linkage, and generous public rate limits without paid subscriptions.

## ADR-003: Crossref for DOI Verification & Bibliographic Enrichment
- **Date:** 2026-11-29
- **Decision:** Verify DOIs against Crossref REST API (`https://api.crossref.org/works/{doi}`) rather than trusting DOI regex format alone.
- **Rationale:** Prevents synthetic DOIs (such as seed `10.1016/j.nexus.*`) from being treated as verified publications.

## ADR-004: Mandatory Provenance Classification & Exclusion of Seed Data from Verified Matches
- **Date:** 2026-11-29
- **Decision:** Classify every profile/publication into `verified_external`, `user_submitted`, or `demonstration_seed`, and exclude `demonstration_seed` from verified production recommendations.
- **Rationale:** Existing seed records (`@example.com`, `10.1016/j.nexus.*`) were built for UI prototyping and must never be presented as real academic evidence.

## ADR-005: Hybrid Retrieval (FAISS Semantic + BM25 Lexical + RRF) with Minimum Relevance Thresholds
- **Date:** 2026-11-29
- **Decision:** Combine dense semantic embeddings (`BAAI/bge-small-en-v1.5`), BM25 keyword matching, RRF fusion, weak-evidence penalties, and hard minimum relevance thresholds.
- **Rationale:** Pure semantic search can return low-relevance candidates for unrelated queries; pure keyword search misses conceptual matches. Returning fewer genuine matches (or an honest no-match state) is superior to padding to `k=10`.

## ADR-006: Decoupled Ingestion Pipeline
- **Date:** 2026-11-29
- **Decision:** Run external scholarly ingestion via dedicated backend ingestion jobs (`ImportJob` + `ExternalRecord`) rather than inside user page requests.
- **Rationale:** Keeps user search fast, respects external API rate limits, and enables idempotent checkpoints and deduplication.
