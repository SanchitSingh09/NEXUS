"use client";

import React, { useState, useCallback } from "react";
import Link from "next/link";
import { Search, BookmarkPlus, CheckCircle2, ThumbsDown, ChevronDown, ChevronUp, SlidersHorizontal, RefreshCw } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type SupportingChunk = {
  chunk_id: string;
  source_type: string;
  source_id: string;
  year?: number | null;
  text_snippet: string;
  highlights: number[][];
  similarity?: number | null;
  bm25_terms: string[];
  semantic_rank?: number | null;
  bm25_rank?: number | null;
  fused_score?: number | null;
};

type SearchHit = {
  profile_id: string;
  profile_type: "researcher" | "expert";
  full_name: string;
  headline?: string | null;
  subtitle?: string | null;
  institution_name?: string | null;
  country?: string | null;
  city?: string | null;
  availability: string;
  availability_updated_at?: string | null;
  orcid?: string | null;
  provenance?: {
    provenance_status: string;
    provenance_label: string;
    is_verified: boolean;
    source_attribution: string;
  };
  match_strength?: {
    category: string;
    reason: string;
  };
  score: number;
  rank: number;
  low_evidence: boolean;
  supporting_chunks: SupportingChunk[];
  matched_keywords: string[];
};

type SearchResponse = {
  results: SearchHit[];
  meta: {
    mode: string;
    k: number;
    took_ms: number;
    under_filled?: boolean;
    fallback?: boolean;
    rebuilding?: boolean;
  };
};

function renderHighlighted(text: string, highlights: number[][]) {
  if (!highlights || highlights.length === 0) return text;
  const sorted = [...highlights].sort((a, b) => a[0] - b[0]);
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  sorted.forEach(([start, end], i) => {
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(
      <mark key={i} className="bg-amber-400/30 text-amber-100 px-0.5 rounded">
        {text.slice(start, end)}
      </mark>
    );
    cursor = Math.max(cursor, end);
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

export function FindCollaboratorsPanel({
  problemId,
  defaultQuery = "",
  defaultProfileType,
  layoutVariant = "list",
}: {
  problemId?: string;
  defaultQuery?: string;
  defaultProfileType?: "researcher" | "expert";
  layoutVariant?: "list" | "grid";
}) {
  const { showToast } = useAuth();
  const [query, setQuery] = useState(defaultQuery);
  const [mode, setMode] = useState<"hybrid" | "semantic" | "keyword">("hybrid");
  const [profileType, setProfileType] = useState<"" | "researcher" | "expert">(defaultProfileType || "");
  const [availability, setAvailability] = useState<"" | "open" | "limited">("");
  const [domain, setDomain] = useState("");
  const [minYear, setMinYear] = useState("");
  const [shortlistedMap, setShortlistedMap] = useState<Record<string, string>>({});

  React.useEffect(() => {
    if (!problemId) return;
    apiClient
      .get<{ items: Array<{ id: string; profileId: string }> }>(`/shortlists?problemId=${problemId}`)
      .then((res) => {
        const map: Record<string, string> = {};
        for (const it of res.data.items || []) {
          map[it.profileId] = it.id;
        }
        setShortlistedMap(map);
      })
      .catch(() => {});
  }, [problemId]);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const [data, setData] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedWhy, setExpandedWhy] = useState<Record<string, boolean>>({});

  const runSearch = useCallback(async () => {
    if (!problemId && query.trim().length < 3) return;
    setLoading(true);
    setError(null);
    try {
      const filters: Record<string, unknown> = {};
      if (profileType) filters.profile_types = [profileType];
      if (availability) filters.availability = [availability];
      if (domain) filters.domains = [domain];
      if (minYear) filters.min_year = parseInt(minYear);

      const res = await apiClient.post<SearchResponse>("/search/profiles", {
        ...(problemId ? { problem_id: problemId } : { query: query.trim() }),
        mode,
        k: 10,
        filters,
        include_evidence: true,
        explain: true,
      });
      setData(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Search failed.");
    } finally {
      setLoading(false);
    }
  }, [problemId, query, mode, profileType, availability, domain, minYear]);

  // Note: Do not auto-run search on /problems/[id] mount to avoid contradicting MatchesTabPanel's initial state.
  // Users explicitly trigger index search via "Search Index" or filter changes after initial search.

  const handleShortlist = async (hit: SearchHit) => {
    if (!problemId) return;
    const existingItemId = shortlistedMap[hit.profile_id];
    if (existingItemId) {
      try {
        await apiClient.delete("/shortlists/items", { body: JSON.stringify({ shortlistItemId: existingItemId }) });
        setShortlistedMap((prev) => {
          const next = { ...prev };
          delete next[hit.profile_id];
          return next;
        });
        showToast(`Removed ${hit.full_name} from shortlist.`, "info");
      } catch (err) {
        showToast(err instanceof ApiClientError ? err.message : "Could not remove from shortlist.", "error");
      }
      return;
    }

    try {
      const res = await apiClient.post<{ item: { id: string } }>("/shortlists/items", {
        problemId,
        profileId: hit.profile_id,
        profileType: hit.profile_type,
      });
      if (res.data?.item?.id) {
        setShortlistedMap((prev) => ({ ...prev, [hit.profile_id]: res.data.item.id }));
      }
      showToast(`Added ${hit.full_name} to shortlist.`, "success");
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Could not shortlist.", "error");
    }
  };

  return (
    <GlassCard className="!p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white flex items-center gap-2">
            <Search className="w-5 h-5 text-indigo-300" aria-hidden="true" />
            Search Indexed Profiles
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Explore and filter indexed researchers and industry experts with minimum relevance thresholds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void runSearch()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            {loading ? "Searching..." : "Search Index"}
          </button>
        <div className="flex items-center gap-1.5" role="group" aria-label="Search mode">
          {(
            [
              { id: "hybrid", tip: "Combines semantic meaning + exact keyword matches (RRF)." },
              { id: "semantic", tip: "Matches conceptual meaning via embeddings." },
              { id: "keyword", tip: "Exact term matching via BM25." },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              title={m.tip}
              onClick={() => setMode(m.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                mode === m.id ? "bg-indigo-600 text-white" : "bg-slate-800/80 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {m.id}
            </button>
          ))}
        </div>
        </div>
      </div>

      {/* Controls */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {!problemId && (
            <input
              type="search"
              aria-label="Semantic collaborator search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && runSearch()}
              placeholder="Describe the challenge or skills needed (e.g., rural fluoride filtration)..."
              className="glass-input flex-1 min-w-[220px] px-3.5 py-2 rounded-xl text-sm"
            />
          )}

          <select
            aria-label="Profile type filter"
            value={profileType}
            onChange={(e) => setProfileType(e.target.value as "" | "researcher" | "expert")}
            className="glass-input px-3 py-2 rounded-xl text-xs"
          >
            <option value="">All Roles</option>
            <option value="researcher">Researchers</option>
            <option value="expert">Industry Experts</option>
          </select>

          <select
            aria-label="Availability filter"
            value={availability}
            onChange={(e) => setAvailability(e.target.value as "" | "open" | "limited")}
            className="glass-input px-3 py-2 rounded-xl text-xs"
          >
            <option value="">Open &amp; Limited</option>
            <option value="open">Open Only</option>
            <option value="limited">Limited Only</option>
          </select>

          <button
            type="button"
            onClick={() => setShowMoreFilters((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-600 text-xs text-slate-200 hover:bg-slate-800"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            More filters
          </button>

          <button
            type="button"
            onClick={runSearch}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            {problemId ? "Search again" : "Search"}
          </button>
        </div>

        {showMoreFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-900/60 border border-slate-700/40">
            <input
              type="text"
              aria-label="Filter by domain slug"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="Domain slug (e.g., clean-water-sanitation)"
              className="glass-input px-3 py-1.5 rounded-lg text-xs"
            />
            <input
              type="number"
              aria-label="Minimum publication/project year"
              value={minYear}
              onChange={(e) => setMinYear(e.target.value)}
              placeholder="Minimum year (e.g., 2022)"
              className="glass-input px-3 py-1.5 rounded-lg text-xs"
            />
          </div>
        )}
      </div>

      {/* Notices */}
      {data?.meta.fallback && (
        <div role="status" className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-xs text-amber-200">
          AI search is offline — showing basic database keyword results.
        </div>
      )}
      {data?.meta.rebuilding && (
        <div role="status" className="p-3 rounded-xl bg-indigo-950/60 border border-indigo-500/40 text-xs text-indigo-200">
          Search index rebuild is currently in progress; results reflect the active snapshot.
        </div>
      )}

      {/* Results */}
      <div aria-live="polite" className="sr-only">
        {data ? `Found ${data.results.length} indexed profile results.` : ""}
      </div>

      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-800/40 animate-pulse" />
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-rose-950/50 border border-rose-500/40 text-sm text-rose-200">
          {error}
        </div>
      )}

      {!loading && data && data.results.length === 0 && (
        <div className="p-6 text-center rounded-xl bg-slate-900/50 border border-slate-700/40 space-y-3">
          <p className="text-sm text-slate-300">No matching collaborators found with the current filters.</p>
          <button
            type="button"
            onClick={() => {
              setProfileType("");
              setAvailability("");
              setDomain("");
              setMinYear("");
            }}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium"
          >
            Clear all filters
          </button>
        </div>
      )}

      {!loading && data && data.results.length > 0 && (
        <ul
          className={
            layoutVariant === "grid"
              ? "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch"
              : "space-y-4"
          }
        >
          {data.results.map((hit) => {
            const whyOpen = Boolean(expandedWhy[hit.profile_id]);
            const profileHref =
              hit.profile_type === "researcher"
                ? `/researchers/${hit.profile_id}`
                : `/experts/${hit.profile_id}`;

            return (
              <li
                key={hit.profile_id}
                className={`p-4 rounded-xl bg-slate-900/60 border border-slate-700/50 space-y-3 min-w-0 ${
                  layoutVariant === "grid" ? "flex flex-col" : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={profileHref} className="text-base font-semibold text-white hover:text-indigo-300">
                        {hit.full_name}
                      </Link>
                      <StatusBadge label={hit.profile_type} variant="info" />
                      <StatusBadge
                        label={hit.availability}
                        variant={hit.availability === "open" ? "success" : "warning"}
                      />
                      {hit.provenance && (
                        <StatusBadge
                          label={hit.provenance.provenance_label}
                          variant={hit.provenance.is_verified ? "success" : "neutral"}
                        />
                      )}
                      {hit.match_strength && (
                        <StatusBadge
                          label={hit.match_strength.category}
                          variant={
                            hit.match_strength.category === "Strong relevance"
                              ? "success"
                              : hit.match_strength.category === "Relevant"
                              ? "info"
                              : "warning"
                          }
                        />
                      )}
                      {hit.low_evidence && <StatusBadge label="limited evidence" variant="neutral" />}
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {hit.headline} {hit.institution_name ? `• ${hit.institution_name}` : ""}
                      {hit.country ? ` (${hit.country})` : ""}
                    </p>
                    {hit.match_strength?.reason && (
                      <p className="text-[11px] text-slate-400 mt-1">{hit.match_strength.reason}</p>
                    )}
                  </div>

                  <div className="text-right shrink-0" title={`Score: ${hit.score.toFixed(4)}`}>
                    <div className="text-[11px] text-slate-400">Rank #{hit.rank}</div>
                    <div className="text-xs text-indigo-200 font-medium">{hit.score.toFixed(4)}</div>
                  </div>
                </div>

                {/* Supporting evidence snippets */}
                {hit.supporting_chunks.length > 0 && (
                  <div className="space-y-2">
                    {hit.supporting_chunks.map((ch) => (
                      <div key={ch.chunk_id} className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 text-xs text-slate-300">
                        <span className="font-semibold text-indigo-300 capitalize mr-1.5">
                          [{ch.source_type}{ch.year ? `, ${ch.year}` : ""}]:
                        </span>
                        {renderHighlighted(ch.text_snippet, ch.highlights)}
                      </div>
                    ))}
                  </div>
                )}

                {hit.matched_keywords.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {hit.matched_keywords.map((kw) => (
                      <StatusBadge key={kw} label={kw} variant="neutral" />
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
                  <div className="flex items-center gap-2">
                    <Link
                      href={profileHref}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600/80 hover:bg-indigo-600 text-white text-xs font-medium"
                    >
                      View profile
                    </Link>
                    {problemId && (
                      <button
                        type="button"
                        onClick={() => handleShortlist(hit)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          shortlistedMap[hit.profile_id]
                            ? "bg-violet-900/60 hover:bg-violet-800/70 text-violet-200 border border-violet-500/50"
                            : "border border-slate-600 text-slate-200 hover:bg-slate-800"
                        }`}
                      >
                        {shortlistedMap[hit.profile_id] ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                            <span>Shortlisted</span>
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Shortlist</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => showToast("Feedback noted — thank you.", "info")}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-rose-300"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
                      Not relevant
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedWhy((prev) => ({ ...prev, [hit.profile_id]: !whyOpen }))}
                    className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline"
                  >
                    Why this result?
                    {whyOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {whyOpen && hit.supporting_chunks[0] && (
                  <div className="p-3 rounded-lg bg-slate-950/80 border border-cyan-500/30 text-xs text-slate-300 space-y-1">
                    <div>
                      <strong>Top evidence:</strong> {hit.supporting_chunks[0].source_type} (semantic sim:{" "}
                      {hit.supporting_chunks[0].similarity?.toFixed(3) ?? "n/a"}, semantic rank:{" "}
                      {hit.supporting_chunks[0].semantic_rank ?? "—"}, keyword rank:{" "}
                      {hit.supporting_chunks[0].bm25_rank ?? "—"})
                    </div>
                    {hit.supporting_chunks[0].bm25_terms.length > 0 && (
                      <div>
                        <strong>Matched keywords:</strong> {hit.supporting_chunks[0].bm25_terms.join(", ")}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </GlassCard>
  );
}
