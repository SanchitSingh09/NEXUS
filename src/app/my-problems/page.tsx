"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  Edit3,
  FileText,
  Globe2,
  PlusCircle,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { useI18n } from "@/components/i18n/I18nProvider";
import { localiseDomain, localiseUrgency } from "@/lib/i18n/domain-labels";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";
import { FALLBACK_CHALLENGE_IMAGE_PATH } from "@/lib/challenges/image-library";

type MyProblem = {
  id: string;
  title: string;
  description: string;
  subdomain?: string | null;
  geography?: string | null;
  urgency: string;
  status: string;
  visibility: string;
  createdAt: string;
  updatedAt?: string;
  submittedAt?: string | null;
  domain?: { slug: string; name: string; icon?: string | null } | null;
  _count?: { matches: number; teams: number };
  coverImage?: {
    assetId: string;
    url: string;
    alt: string;
    isFallback: boolean;
  } | null;
};

type SortOption = "newest" | "updated" | "alphabetical" | "matches";

export default function MyProblemsPage() {
  const { t } = useI18n();
  const { user, showToast } = useAuth();
  const { data, loading, error, refetch } = useApiQuery<MyProblem[]>(
    user ? "/problems?mine=true&limit=50" : null
  );

  const [activeTab, setActiveTab] = useState<"submitted" | "drafts">(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("tab") === "drafts") return "drafts";
    }
    return "submitted";
  });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [domainFilter, setDomainFilter] = useState("");
  const [matchFilter, setMatchFilter] = useState<"" | "with_matches" | "no_matches">("");
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Separate submitted challenges from drafts
  const submittedChallenges = useMemo(
    () => (data ?? []).filter((p) => p.status !== "draft"),
    [data]
  );

  const draftChallenges = useMemo(
    () => (data ?? []).filter((p) => p.status === "draft"),
    [data]
  );

  const draftCount = draftChallenges.length;

  const metrics = useMemo(() => {
    const total = submittedChallenges.length;
    const underReview = submittedChallenges.filter(
      (p) => p.status === "submitted" || p.status === "under_review"
    ).length;
    const withMatches = submittedChallenges.filter((p) => (p._count?.matches ?? 0) > 0).length;
    const activeCollab = submittedChallenges.filter(
      (p) => p.status === "matched" || p.status === "in_progress"
    ).length;
    return { total, underReview, withMatches, activeCollab };
  }, [submittedChallenges]);

  const draftMetrics = useMemo(() => {
    const total = draftChallenges.length;
    const privateDrafts = draftChallenges.filter((p) => p.visibility === "private").length;
    const withDomain = draftChallenges.filter((p) => Boolean(p.domain)).length;
    return { total, privateDrafts, withDomain };
  }, [draftChallenges]);

  const availableDomains = useMemo(() => {
    const source = activeTab === "submitted" ? submittedChallenges : draftChallenges;
    const map = new Map<string, string>();
    for (const p of source) {
      if (p.domain) {
        map.set(p.domain.slug, localiseDomain(p.domain.slug, p.domain.name, t));
      }
    }
    return Array.from(map.entries());
  }, [activeTab, submittedChallenges, draftChallenges, t]);

  const filteredChallenges = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = submittedChallenges.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (domainFilter && p.domain?.slug !== domainFilter) return false;
      const matchCount = p._count?.matches ?? 0;
      if (matchFilter === "with_matches" && matchCount === 0) return false;
      if (matchFilter === "no_matches" && matchCount > 0) return false;
      if (q) {
        const hay = `${p.title} ${p.description} ${p.subdomain ?? ""} ${p.geography ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "alphabetical") return a.title.localeCompare(b.title);
      if (sortBy === "matches") return (b._count?.matches ?? 0) - (a._count?.matches ?? 0);
      if (sortBy === "updated") {
        const ua = new Date(a.updatedAt ?? a.createdAt).getTime();
        const ub = new Date(b.updatedAt ?? b.createdAt).getTime();
        return ub - ua;
      }
      const sa = new Date(a.submittedAt ?? a.createdAt).getTime();
      const sb = new Date(b.submittedAt ?? b.createdAt).getTime();
      return sb - sa;
    });

    return list;
  }, [submittedChallenges, search, statusFilter, domainFilter, matchFilter, sortBy]);

  const filteredDrafts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = draftChallenges.filter((p) => {
      if (domainFilter && p.domain?.slug !== domainFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.description} ${p.subdomain ?? ""} ${p.geography ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "alphabetical") return a.title.localeCompare(b.title);
      const ua = new Date(a.updatedAt ?? a.createdAt).getTime();
      const ub = new Date(b.updatedAt ?? b.createdAt).getTime();
      return ub - ua;
    });

    return list;
  }, [draftChallenges, search, domainFilter, sortBy]);

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/problems/${id}`);
      setConfirmDeleteId(null);
      showToast("Challenge deleted.", "info");
      refetch();
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Delete failed.", "error");
    }
  };

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("");
    setDomainFilter("");
    setMatchFilter("");
    setSortBy("newest");
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {t("dash.myChallenges")}
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Review your submitted societal challenges, track status, and inspect matched researchers and industry experts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start">
          <Link
            href="/problems/new"
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors shrink-0 whitespace-nowrap shadow-sm shadow-indigo-600/30"
          >
            <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            {t("myProblems.newChallenge")}
          </Link>
        </div>
      </div>

      {/* Workspace Tabs (Exact 1:1 Agreement with Rendered Cards) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab("submitted");
              setStatusFilter("");
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
              activeTab === "submitted"
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                : "bg-slate-900/60 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-800"
            }`}
          >
            <span>Submitted Challenges</span>
            <span
              className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                activeTab === "submitted"
                  ? "bg-indigo-700 text-white"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              {submittedChallenges.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("drafts");
              setStatusFilter("");
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
              activeTab === "drafts"
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                : "bg-slate-900/60 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-800"
            }`}
          >
            <span>Drafts</span>
            <span
              className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                activeTab === "drafts"
                  ? "bg-indigo-700 text-white"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              {draftCount}
            </span>
          </button>
        </div>
        {draftCount > 0 && activeTab === "drafts" && (
          <Link
            href="/drafts"
            className="text-xs text-indigo-400 hover:text-indigo-300 font-medium inline-flex items-center gap-1"
          >
            Open Full Drafts Workspace →
          </Link>
        )}
      </div>

      {/* Informative Alignment Banner (if user has drafts but is viewing submitted challenges) */}
      {draftCount > 0 && activeTab === "submitted" && (
        <div className="rounded-xl border border-indigo-500/20 bg-indigo-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-indigo-200">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
            <span>
              You have <strong>{submittedChallenges.length} submitted {submittedChallenges.length === 1 ? "challenge" : "challenges"}</strong> and <strong>{draftCount} saved {draftCount === 1 ? "draft" : "drafts"}</strong> in your account.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("drafts")}
            className="font-medium text-indigo-300 hover:text-white underline cursor-pointer"
          >
            View {draftCount} {draftCount === 1 ? "draft" : "drafts"} →
          </button>
        </div>
      )}

      {/* Metrics Row (Strictly derived from the current active workspace) */}
      {!loading && !error && activeTab === "submitted" && submittedChallenges.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <GlassCard className="p-4">
            <div className="text-xs text-slate-400">Total Submitted</div>
            <div className="text-2xl font-bold text-white mt-1 tabular-nums">{metrics.total}</div>
          </GlassCard>
          <GlassCard className="p-4">
            <div className="text-xs text-slate-400">Submitted / Under Review</div>
            <div className="text-2xl font-bold text-indigo-300 mt-1 tabular-nums">{metrics.underReview}</div>
          </GlassCard>
          <GlassCard className="p-4">
            <div className="text-xs text-slate-400">With Matched Collaborators</div>
            <div className="text-2xl font-bold text-emerald-300 mt-1 tabular-nums">{metrics.withMatches}</div>
          </GlassCard>
          <GlassCard className="p-4">
            <div className="text-xs text-slate-400">Matched / In Progress</div>
            <div className="text-2xl font-bold text-cyan-300 mt-1 tabular-nums">{metrics.activeCollab}</div>
          </GlassCard>
        </div>
      )}

      {!loading && !error && activeTab === "drafts" && draftChallenges.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          <GlassCard className="p-4">
            <div className="text-xs text-slate-400">Total Saved Drafts</div>
            <div className="text-2xl font-bold text-amber-300 mt-1 tabular-nums">{draftMetrics.total}</div>
          </GlassCard>
          <GlassCard className="p-4">
            <div className="text-xs text-slate-400">Private Workspaces</div>
            <div className="text-2xl font-bold text-slate-200 mt-1 tabular-nums">{draftMetrics.privateDrafts}</div>
          </GlassCard>
          <GlassCard className="p-4">
            <div className="text-xs text-slate-400">Categorized by Domain</div>
            <div className="text-2xl font-bold text-indigo-300 mt-1 tabular-nums">{draftMetrics.withDomain}</div>
          </GlassCard>
        </div>
      )}

      {/* Search, Filters & Sorting Toolbar */}
      {!loading && !error && (activeTab === "submitted" ? submittedChallenges.length > 0 : draftChallenges.length > 0) && (
        <GlassCard className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2 relative">
              <label htmlFor="my-challenges-search" className="sr-only">
                {activeTab === "submitted" ? "Search your submitted challenges" : "Search your drafts"}
              </label>
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" aria-hidden="true" />
              <input
                id="my-challenges-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by title, description, or location..."
                className="glass-input w-full pl-10 pr-3 py-2 rounded-xl text-sm"
              />
            </div>

            {activeTab === "submitted" && (
              <select
                aria-label="Filter by submission status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="glass-input w-full px-3 py-2 rounded-xl text-xs"
              >
                <option value="">All Statuses</option>
                <option value="submitted">Submitted</option>
                <option value="under_review">Under Review</option>
                <option value="matched">Matched</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
            )}

            <select
              aria-label="Filter by primary domain"
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value)}
              className="glass-input w-full px-3 py-2 rounded-xl text-xs"
            >
              <option value="">All Domains</option>
              {availableDomains.map(([slug, label]) => (
                <option key={slug} value={slug}>
                  {label}
                </option>
              ))}
            </select>

            {activeTab === "submitted" && (
              <select
                aria-label="Filter by match availability"
                value={matchFilter}
                onChange={(e) => setMatchFilter(e.target.value as "" | "with_matches" | "no_matches")}
                className="glass-input w-full px-3 py-2 rounded-xl text-xs"
              >
                <option value="">All Match States</option>
                <option value="with_matches">Has Matched Collaborators</option>
                <option value="no_matches">No Matches Yet</option>
              </select>
            )}

            <select
              aria-label="Sort challenges"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="glass-input w-full px-3 py-2 rounded-xl text-xs"
            >
              <option value="newest">Most Recently Created</option>
              <option value="updated">Last Updated</option>
              <option value="alphabetical">Alphabetical (A–Z)</option>
              {activeTab === "submitted" && <option value="matches">Most Matched Collaborators</option>}
            </select>
          </div>
        </GlassCard>
      )}

      {/* Main Content States */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 animate-pulse h-64" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-500/30 bg-slate-900/70 p-6 space-y-3">
          <p className="text-sm font-semibold text-rose-300">{t("state.unableToLoad")}</p>
          <p className="text-xs text-slate-300">{error.message}</p>
          <button
            type="button"
            onClick={refetch}
            className="inline-flex items-center h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
          >
            {t("common.retry")}
          </button>
        </div>
      ) : activeTab === "submitted" ? (
        submittedChallenges.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-10 text-center space-y-3">
            <FileText className="w-8 h-8 text-slate-500 mx-auto" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">{t("myProblems.emptyTitle")}</h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              {t("myProblems.emptyDesc")}
            </p>
            <div className="pt-2 flex items-center justify-center gap-3">
              <Link
                href="/problems/new"
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"
              >
                <PlusCircle className="w-4 h-4" aria-hidden="true" />
                {t("problems.submitChallenge")}
              </Link>
              {draftCount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab("drafts")}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium transition-colors"
                >
                  <Edit3 className="w-4 h-4 text-amber-400" aria-hidden="true" />
                  View Drafts ({draftCount})
                </button>
              )}
            </div>
          </div>
        ) : filteredChallenges.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center space-y-3">
            <p className="text-sm text-slate-200 font-medium">No submitted challenges match your current filters.</p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 items-stretch">
            {filteredChallenges.map((p) => {
              const matchCount = p._count?.matches ?? 0;
              const submittedDate = new Date(p.submittedAt ?? p.createdAt).toLocaleDateString();
              const updatedDate = p.updatedAt ? new Date(p.updatedAt).toLocaleDateString() : null;

              return (
                <GlassCard
                  key={p.id}
                  className="!p-0 overflow-hidden flex flex-col justify-between hover:border-indigo-400/50 transition-colors"
                >
                  {/* Top Area: Optional Authorised Cover Image + Status Badges */}
                  <div>
                    {p.coverImage?.url && !p.coverImage.isFallback && (
                      <div className="aspect-video w-full overflow-hidden bg-slate-900/90 border-b border-slate-700/50">
                        <img
                          src={p.coverImage.url}
                          alt={p.coverImage.alt}
                          width={800}
                          height={450}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            const target = e.currentTarget;
                            if (!target.dataset.fallbackApplied) {
                              target.dataset.fallbackApplied = "1";
                              target.src = FALLBACK_CHALLENGE_IMAGE_PATH;
                            }
                          }}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    <div className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge label={p.status.replace("_", " ")} variant="info" />
                        <StatusBadge label={localiseUrgency(p.urgency, t)} variant="neutral" />
                        <StatusBadge label={p.visibility.replace("_", " ")} variant="neutral" />
                      </div>

                      {/* Middle Area: Exact Title, Short Preview, Domain/Subdomain, Geography */}
                      <div className="space-y-2">
                        <Link
                          href={`/problems/${p.id}?from=my-challenges`}
                          className="block text-lg font-semibold text-white hover:text-indigo-300 transition-colors"
                        >
                          {p.title}
                        </Link>
                        <p className="text-sm text-slate-300 line-clamp-3 leading-relaxed">
                          {p.description}
                        </p>
                      </div>

                      <div className="space-y-1.5 pt-1">
                        {p.domain && (
                          <div className="text-xs text-indigo-300 font-medium">
                            {p.domain.icon ? `${p.domain.icon} ` : ""}
                            {localiseDomain(p.domain.slug, p.domain.name, t)}
                            {p.subdomain ? <span className="text-slate-400 font-normal"> · {p.subdomain}</span> : null}
                          </div>
                        )}
                        {p.geography && (
                          <div className="flex items-center gap-1.5 text-xs text-slate-400">
                            <Globe2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{p.geography}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Bottom Area: Dates, Match Status, Actions */}
                  <div className="px-5 py-4 border-t border-slate-800/80 bg-slate-950/30 space-y-3 mt-auto">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        Submitted {submittedDate}
                        {updatedDate && updatedDate !== submittedDate ? ` · Updated ${updatedDate}` : ""}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-slate-200">
                        {matchCount > 0 ? (
                          <>
                            <Users className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                            <span className="text-emerald-300">
                              {matchCount} {matchCount === 1 ? "matched collaborator" : "matched collaborators"}
                            </span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                            <span className="text-slate-400">Matching not yet run</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/problems/${p.id}?from=my-challenges`}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors whitespace-nowrap"
                      >
                        View Challenge &amp; Matches
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                      {confirmDeleteId === p.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDelete(p.id)}
                            className="h-9 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-9 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(p.id)}
                          aria-label={`Delete ${p.title}`}
                          className="inline-flex items-center justify-center h-9 w-9 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-950/60 transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        )
      ) : (
        /* DRAFTS TAB VIEW */
        draftChallenges.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-10 text-center space-y-3">
            <Edit3 className="w-8 h-8 text-slate-500 mx-auto" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">No Saved Drafts</h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              You don&apos;t have any pending challenge drafts. Any draft started from the creation wizard will appear here.
            </p>
            <div className="pt-2">
              <Link
                href="/problems/new"
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"
              >
                <PlusCircle className="w-4 h-4" aria-hidden="true" />
                Start a New Challenge
              </Link>
            </div>
          </div>
        ) : filteredDrafts.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center space-y-3">
            <p className="text-sm text-slate-200 font-medium">No drafts match your current filters.</p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 items-stretch">
            {filteredDrafts.map((p) => {
              const createdDate = new Date(p.createdAt).toLocaleDateString();
              const updatedDate = p.updatedAt ? new Date(p.updatedAt).toLocaleDateString() : null;

              return (
                <GlassCard
                  key={p.id}
                  className="!p-0 overflow-hidden flex flex-col justify-between hover:border-amber-400/50 transition-colors"
                >
                  <div className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20">
                        Draft
                      </span>
                      <StatusBadge label={localiseUrgency(p.urgency, t)} variant="neutral" />
                      <StatusBadge label={p.visibility.replace("_", " ")} variant="neutral" />
                    </div>

                    <div className="space-y-2">
                      <h3 className="block text-lg font-semibold text-white">
                        {p.title}
                      </h3>
                      <p className="text-sm text-slate-300 line-clamp-3 leading-relaxed">
                        {p.description}
                      </p>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      {p.domain && (
                        <div className="text-xs text-indigo-300 font-medium">
                          {p.domain.icon ? `${p.domain.icon} ` : ""}
                          {localiseDomain(p.domain.slug, p.domain.name, t)}
                          {p.subdomain ? <span className="text-slate-400 font-normal"> · {p.subdomain}</span> : null}
                        </div>
                      )}
                      {p.geography && (
                        <div className="flex items-center gap-1.5 text-xs text-slate-400">
                          <Globe2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{p.geography}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Bottom Area: Dates & Actions */}
                  <div className="px-5 py-4 border-t border-slate-800/80 bg-slate-950/30 space-y-3 mt-auto">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        Created {createdDate}
                        {updatedDate && updatedDate !== createdDate ? ` · Saved ${updatedDate}` : ""}
                      </span>
                      <span className="text-amber-400/80 font-medium text-[11px]">
                        Not yet submitted
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/problems/new?draftId=${p.id}`}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-medium text-white transition-colors whitespace-nowrap"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        Continue Draft
                      </Link>
                      {confirmDeleteId === p.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDelete(p.id)}
                            className="h-9 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-9 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(p.id)}
                          aria-label={`Delete ${p.title}`}
                          className="inline-flex items-center justify-center h-9 w-9 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-950/60 transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
