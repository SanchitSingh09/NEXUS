"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BookmarkCheck,
  Trash2,
  Award,
  MessageSquare,
  History,
  ExternalLink,
  Layers,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { GlassCard } from "@/components/ui/GlassPrimitives";
import { apiClient } from "@/lib/api/client";
import { ShortlistCandidateItem } from "@/lib/research/shortlist-service";
import { ComparisonResult } from "@/lib/research/candidate-comparison";
import { EvaluationNotesModal } from "@/components/shortlist/EvaluationNotesModal";
import { StructuredAssessmentModal } from "@/components/shortlist/StructuredAssessmentModal";
import { DecisionHistoryModal } from "@/components/shortlist/DecisionHistoryModal";
import { SelectionConfirmationModal } from "@/components/shortlist/SelectionConfirmationModal";
import { CandidateComparisonView } from "@/components/shortlist/CandidateComparisonView";

type ShortlistData = {
  shortlistId: string;
  problemId: string;
  items: ShortlistCandidateItem[];
  counts: {
    total: number;
    saved: number;
    under_review: number;
    strong_candidate: number;
    selected: number;
    not_selected: number;
  };
};

type ShortlistTabPanelProps = {
  problemId: string;
  currentUserId?: string;
};

export function ShortlistTabPanel({ problemId, currentUserId }: ShortlistTabPanelProps) {
  const [data, setData] = useState<ShortlistData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Comparison selection
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const [comparisonData, setComparisonData] = useState<ComparisonResult | null>(null);
  const [comparing, setComparing] = useState(false);
  const [loadingComparison, setLoadingComparison] = useState(false);

  // Modals state
  const [notesTarget, setNotesTarget] = useState<ShortlistCandidateItem | null>(null);
  const [assessmentTarget, setAssessmentTarget] = useState<ShortlistCandidateItem | null>(null);
  const [historyTarget, setHistoryTarget] = useState<ShortlistCandidateItem | null>(null);
  const [selectionPendingItem, setSelectionPendingItem] = useState<{ id: string; name: string } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchShortlist = useCallback(async () => {
    try {
      const res = await apiClient.get<ShortlistData>(`/shortlists?problemId=${problemId}`);
      setData(res.data);
      setLoading(false);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load shortlist");
      setLoading(false);
    }
  }, [problemId]);

  useEffect(() => {
    let active = true;
    apiClient
      .get<ShortlistData>(`/shortlists?problemId=${problemId}`)
      .then((res) => {
        if (active) {
          setData(res.data);
          setLoading(false);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load shortlist");
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [problemId]);

  // Handle status update
  const handleStatusChange = async (shortlistItemId: string, newStatus: string) => {
    if (newStatus === "selected") {
      const item = data?.items.find((i) => i.id === shortlistItemId);
      if (item) {
        setSelectionPendingItem({ id: shortlistItemId, name: item.displayName });
        return;
      }
    }
    await executeStatusChange(shortlistItemId, newStatus);
  };

  const executeStatusChange = async (shortlistItemId: string, newStatus: string) => {
    setActionLoading(true);
    try {
      await apiClient.patch(`/shortlists/items/${shortlistItemId}/status`, { status: newStatus });
      await fetchShortlist();
      // If currently comparing, refresh comparison data as well
      if (comparing && comparisonData) {
        handleRunComparison();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update status");
    } finally {
      setActionLoading(false);
      setSelectionPendingItem(null);
    }
  };

  // Handle candidate removal
  const handleRemove = async (shortlistItemId: string) => {
    if (!confirm("Remove this candidate from your challenge shortlist?")) return;
    try {
      await apiClient.delete("/shortlists/items", { body: JSON.stringify({ shortlistItemId }) });
      setSelectedForCompare((prev) => prev.filter((id) => id !== shortlistItemId));
      await fetchShortlist();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to remove candidate");
    }
  };

  // Comparison toggle
  const toggleSelectForCompare = (profileId: string) => {
    setSelectedForCompare((prev) => {
      if (prev.includes(profileId)) {
        return prev.filter((id) => id !== profileId);
      }
      if (prev.length >= 4) {
        return prev;
      }
      return [...prev, profileId];
    });
  };

  // Launch comparison
  const handleRunComparison = async () => {
    if (selectedForCompare.length < 2) return;
    setLoadingComparison(true);
    setError(null);

    try {
      const res = await apiClient.post<ComparisonResult>(`/problems/${problemId}/comparison`, {
        profileIds: selectedForCompare,
      });
      setComparisonData(res.data);
      setComparing(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to compare candidates");
    } finally {
      setLoadingComparison(false);
    }
  };

  const filteredItems = data?.items.filter((item) => {
    if (statusFilter === "all") return true;
    return item.evaluationStatus === statusFilter;
  }) || [];

  const getFreshnessPill = (freshness: string) => {
    switch (freshness) {
      case "recently_confirmed":
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Confirmed</span>;
      case "externally_updated":
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">Synced</span>;
      case "older_information":
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">Older</span>;
      default:
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-400 border border-slate-700">Unknown</span>;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "selected":
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">Selected</span>;
      case "strong_candidate":
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-violet-500/10 text-violet-300 border border-violet-500/30">Strong Candidate</span>;
      case "under_review":
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-500/10 text-blue-300 border border-blue-500/30">Under Review</span>;
      case "not_selected":
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-500/10 text-rose-300 border border-rose-500/30">Not Selected</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">Saved</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Header */}
      <GlassCard className="p-5 space-y-4 border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <BookmarkCheck className="w-5 h-5 text-violet-400" />
              <h2 className="text-base font-bold text-slate-100">Shortlisted Candidates &amp; Evaluation</h2>
            </div>
            <p className="text-xs text-slate-400">
              Save, organize, compare side-by-side, and record private team evaluations before final selection.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchShortlist}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-colors"
              title="Refresh shortlist"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            {comparing ? (
              <button
                type="button"
                onClick={() => setComparing(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
              >
                Back to Shortlist Cards
              </button>
            ) : (
              <button
                type="button"
                disabled={selectedForCompare.length < 2 || loadingComparison}
                onClick={handleRunComparison}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-50 transition-colors flex items-center gap-1.5 shadow-md shadow-violet-950/40"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>
                  {loadingComparison
                    ? "Comparing..."
                    : `Compare Candidates (${selectedForCompare.length}/4)`}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Counts Bar */}
        {data && (
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`p-2 rounded-xl text-left border transition-all ${
                statusFilter === "all"
                  ? "bg-violet-600/20 border-violet-500/40"
                  : "bg-slate-900/60 border-slate-800/80 hover:bg-slate-850"
              }`}
            >
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">Total</div>
              <div className="text-base font-bold text-slate-100">{data.counts.total}</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("saved")}
              className={`p-2 rounded-xl text-left border transition-all ${
                statusFilter === "saved"
                  ? "bg-slate-700/40 border-slate-500"
                  : "bg-slate-900/60 border-slate-800/80 hover:bg-slate-850"
              }`}
            >
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">Saved</div>
              <div className="text-base font-bold text-slate-300">{data.counts.saved}</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("under_review")}
              className={`p-2 rounded-xl text-left border transition-all ${
                statusFilter === "under_review"
                  ? "bg-blue-600/20 border-blue-500/40"
                  : "bg-slate-900/60 border-slate-800/80 hover:bg-slate-850"
              }`}
            >
              <div className="text-[10px] text-blue-400 uppercase tracking-wider">Under Review</div>
              <div className="text-base font-bold text-blue-300">{data.counts.under_review}</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("strong_candidate")}
              className={`p-2 rounded-xl text-left border transition-all ${
                statusFilter === "strong_candidate"
                  ? "bg-violet-600/20 border-violet-500/40"
                  : "bg-slate-900/60 border-slate-800/80 hover:bg-slate-850"
              }`}
            >
              <div className="text-[10px] text-violet-400 uppercase tracking-wider">Strong Fit</div>
              <div className="text-base font-bold text-violet-300">{data.counts.strong_candidate}</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("selected")}
              className={`p-2 rounded-xl text-left border transition-all ${
                statusFilter === "selected"
                  ? "bg-emerald-600/20 border-emerald-500/40"
                  : "bg-slate-900/60 border-slate-800/80 hover:bg-slate-850"
              }`}
            >
              <div className="text-[10px] text-emerald-400 uppercase tracking-wider">Selected</div>
              <div className="text-base font-bold text-emerald-300">{data.counts.selected}</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("not_selected")}
              className={`p-2 rounded-xl text-left border transition-all ${
                statusFilter === "not_selected"
                  ? "bg-rose-600/20 border-rose-500/40"
                  : "bg-slate-900/60 border-slate-800/80 hover:bg-slate-850"
              }`}
            >
              <div className="text-[10px] text-rose-400 uppercase tracking-wider">Not Selected</div>
              <div className="text-base font-bold text-rose-300">{data.counts.not_selected}</div>
            </button>
          </div>
        )}
      </GlassCard>

      {/* Floating Selection Bar for Comparison */}
      {selectedForCompare.length > 0 && !comparing && (
        <div className="sticky top-4 z-30 p-3 rounded-2xl bg-slate-900/95 border border-violet-500/40 shadow-2xl backdrop-blur-md flex flex-wrap items-center justify-between gap-3 animate-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-3">
            <div className="px-2.5 py-1 rounded-lg bg-violet-500/10 border border-violet-500/30 text-xs font-bold text-violet-300">
              {selectedForCompare.length} of 4 selected
            </div>
            <span className="text-xs text-slate-300">
              {selectedForCompare.length < 2
                ? "Select at least 1 more candidate to launch side-by-side comparison"
                : "Ready for side-by-side multi-dimensional comparison"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedForCompare([])}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={selectedForCompare.length < 2 || loadingComparison}
              onClick={handleRunComparison}
              className="px-4 py-1.5 rounded-lg text-xs font-bold bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-50 transition-colors flex items-center gap-1.5 shadow-md shadow-violet-950/50"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{loadingComparison ? "Comparing..." : "Launch Side-by-Side Comparison"}</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Content Area */}
      {comparing && comparisonData ? (
        <CandidateComparisonView
          data={comparisonData}
          onStatusChange={handleStatusChange}
          onOpenNotes={(shortlistItemId) => {
            const item = data?.items.find((i) => i.id === shortlistItemId);
            if (item) setNotesTarget(item);
          }}
          onOpenAssessment={(shortlistItemId) => {
            const item = data?.items.find((i) => i.id === shortlistItemId);
            if (item) setAssessmentTarget(item);
          }}
        />
      ) : (
        <div className="space-y-4">
          {loading ? (
            <div className="py-16 text-center text-xs text-slate-400">Loading shortlist candidates...</div>
          ) : filteredItems.length === 0 ? (
            <GlassCard className="p-12 text-center space-y-3 border-dashed border-slate-800">
              <BookmarkCheck className="w-10 h-10 text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-300">
                {statusFilter === "all"
                  ? "No candidates shortlisted for this challenge yet."
                  : `No candidates with evaluation status "${statusFilter.replace("_", " ")}".`}
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Explore the <strong>Matched Collaborators</strong> tab or search indexed profiles to add promising researchers and industry experts to this challenge shortlist.
              </p>
            </GlassCard>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredItems.map((item) => {
                const isSelectedForCompare = selectedForCompare.includes(item.profileId);
                const scorePct = item.match ? Math.round(item.match.score * 100) : null;

                return (
                  <GlassCard
                    key={item.id}
                    className={`flex flex-col p-5 space-y-4 border transition-all ${
                      isSelectedForCompare
                        ? "border-violet-500/70 bg-violet-950/20 shadow-lg shadow-violet-950/30"
                        : "border-slate-800 hover:border-slate-700 bg-slate-900/60"
                    }`}
                  >
                    {/* Header Row: Selection Checkbox + Profile Identity */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <label className="mt-1 flex items-center cursor-pointer" title="Select for comparison (up to 4)">
                          <input
                            type="checkbox"
                            checked={isSelectedForCompare}
                            disabled={!isSelectedForCompare && selectedForCompare.length >= 4}
                            onChange={() => toggleSelectForCompare(item.profileId)}
                            className="w-4 h-4 rounded border-slate-700 bg-slate-950 text-violet-600 focus:ring-violet-500/50 cursor-pointer"
                          />
                        </label>

                        <div className="space-y-0.5">
                          <Link
                            href={`/${item.profileType === "researcher" ? "researchers" : "experts"}/${item.profileId}`}
                            className="text-sm font-bold text-slate-100 hover:text-violet-300 transition-colors flex items-center gap-1.5"
                          >
                            <span>{item.displayName}</span>
                            <ExternalLink className="w-3 h-3 text-slate-400" />
                          </Link>
                          <div className="text-xs text-slate-400">{item.title || "Subject Matter Expert"}</div>
                          <div className="text-xs text-slate-300 font-medium">
                            {item.institutionName || "Affiliation not specified"}
                          </div>
                        </div>
                      </div>

                      {/* Score Badge */}
                      {scorePct !== null && (
                        <div className="flex flex-col items-end">
                          <span className="text-sm font-bold text-violet-300">{scorePct}%</span>
                          <span className="text-[10px] text-slate-400 font-medium">
                            {item.match?.fitLabel || "Match"}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Meta & Badges */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {getStatusBadge(item.evaluationStatus)}
                      {getFreshnessPill(item.freshness)}
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                        {item.provenance.source}
                      </span>
                      {item.match?.evidenceCoverageTier && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          {item.match.evidenceCoverageTier} Coverage
                        </span>
                      )}
                    </div>

                    {/* Expertise Areas */}
                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                        Core Competencies
                      </div>
                      <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                        {item.primaryExpertise.slice(0, 4).map((exp) => (
                          <span
                            key={exp}
                            className="px-2 py-0.5 rounded text-[11px] bg-slate-800/80 text-slate-200 border border-slate-700/60"
                          >
                            {exp}
                          </span>
                        ))}
                        {item.skills.slice(0, 2).map((sk) => (
                          <span
                            key={sk}
                            className="px-2 py-0.5 rounded text-[11px] bg-slate-850 text-slate-400 border border-slate-800"
                          >
                            {sk}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Rationale Snippet if available */}
                    {item.match?.rationaleSummary && (
                      <p className="text-xs text-slate-300 line-clamp-2 italic bg-slate-950/40 p-2 rounded-lg border border-slate-800/60">
                        &quot;{item.match.rationaleSummary}&quot;
                      </p>
                    )}

                    {/* Evaluation Status Dropdown */}
                    <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">Status:</span>
                        <select
                          value={item.evaluationStatus}
                          onChange={(e) => handleStatusChange(item.id, e.target.value)}
                          className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 capitalize focus:outline-none focus:border-violet-500"
                        >
                          <option value="saved">Saved</option>
                          <option value="under_review">Under Review</option>
                          <option value="strong_candidate">Strong Candidate</option>
                          <option value="selected">Selected</option>
                          <option value="not_selected">Not Selected</option>
                        </select>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemove(item.id)}
                        className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                        title="Remove from shortlist"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Action Buttons: Notes, Assess, History */}
                    <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-850">
                      <button
                        type="button"
                        onClick={() => setNotesTarget(item)}
                        className="py-1.5 px-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <MessageSquare className="w-3 h-3 text-violet-400" />
                        <span>Notes ({item.notesCount})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAssessmentTarget(item)}
                        className="py-1.5 px-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Award className="w-3 h-3 text-indigo-400" />
                        <span>{item.currentUserAssessment ? "Assessed" : "Assess"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setHistoryTarget(item)}
                        className="py-1.5 px-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <History className="w-3 h-3 text-slate-400" />
                        <span>History</span>
                      </button>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {selectionPendingItem && (
        <SelectionConfirmationModal
          candidateName={selectionPendingItem.name}
          loading={actionLoading}
          onConfirm={() => executeStatusChange(selectionPendingItem.id, "selected")}
          onCancel={() => setSelectionPendingItem(null)}
        />
      )}

      {notesTarget && (
        <EvaluationNotesModal
          shortlistItemId={notesTarget.id}
          candidateName={notesTarget.displayName}
          initialNotes={notesTarget.notes}
          currentUserId={currentUserId}
          onClose={() => setNotesTarget(null)}
          onNotesUpdated={fetchShortlist}
        />
      )}

      {assessmentTarget && (
        <StructuredAssessmentModal
          shortlistItemId={assessmentTarget.id}
          candidateName={assessmentTarget.displayName}
          existingAssessment={assessmentTarget.currentUserAssessment}
          onClose={() => setAssessmentTarget(null)}
          onSaved={fetchShortlist}
        />
      )}

      {historyTarget && (
        <DecisionHistoryModal
          shortlistItemId={historyTarget.id}
          candidateName={historyTarget.displayName}
          onClose={() => setHistoryTarget(null)}
        />
      )}
    </div>
  );
}
