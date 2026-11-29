"use client";

import React, { useState } from "react";
import { Bookmark, Handshake, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { StatusBadge } from "@/components/ui/GlassPrimitives";

export type ComparisonFieldRow = {
  dimension: string;
  source_value: string;
  target_value: string;
  status: "shared" | "different" | "not_specified" | "insufficient_evidence";
};

export type SimilarChallengeMatch = {
  relationship_id?: string;
  target_problem_id: string;
  title: string;
  short_description: string;
  domain?: string | null;
  geography?: string | null;
  visibility?: string;
  created_at?: string | null;
  is_demonstration?: boolean;
  relationship_type: string;
  discovery_method?: string;
  explanation: {
    shared_problem?: string | null;
    shared_objectives?: string | null;
    common_stakeholders?: string[];
    common_research_areas?: string[];
    contextual_similarities?: string[];
    important_differences?: string[];
    missing_information?: string[];
    reason?: string;
    facts_in_both?: string[];
    uncertain_interpretations?: string[];
  };
  comparison_rows: ComparisonFieldRow[];
};

const STATUS_BADGE: Record<ComparisonFieldRow["status"], { label: string; variant: "success" | "warning" | "neutral" | "info" }> = {
  shared: { label: "Shared information", variant: "success" },
  different: { label: "Different information", variant: "warning" },
  not_specified: { label: "Not specified", variant: "neutral" },
  insufficient_evidence: { label: "Insufficient evidence", variant: "info" },
};

export function ChallengeComparisonModal({
  sourceTitle,
  match,
  onClose,
}: {
  sourceTitle: string;
  match: SimilarChallengeMatch;
  onClose: () => void;
}) {
  const [feedbackSent, setFeedbackSent] = useState<string | null>(null);
  const [feedbackErr, setFeedbackErr] = useState<string | null>(null);

  const sendFeedback = async (
    feedbackType: "relevant" | "not_relevant" | "incorrect_duplicate" | "related_not_duplicate" | "useful_collaboration",
    reviewStatus?: "saved" | "collaboration_requested"
  ) => {
    if (!match.relationship_id) {
      setFeedbackSent(`Recorded locally: ${feedbackType.replaceAll("_", " ")}`);
      return;
    }
    setFeedbackErr(null);
    try {
      await apiClient.post(`/relationships/${match.relationship_id}/feedback`, {
        feedbackType,
        ...(reviewStatus ? { reviewStatus } : {}),
      });
      setFeedbackSent(`Feedback saved: ${feedbackType.replaceAll("_", " ")}`);
    } catch (err) {
      setFeedbackErr(err instanceof ApiClientError ? err.message : "Could not save feedback.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Challenge Comparison"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 max-h-[90vh] flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-white">Side-by-Side Challenge Comparison</h2>
              <StatusBadge label={match.relationship_type.replaceAll("_", " ")} variant="info" />
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Comparing &ldquo;{sourceTitle || "Your Draft"}&rdquo; with &ldquo;{match.title}&rdquo;
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close comparison" className="p-1 text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto space-y-4 pr-1 text-xs">
          {match.explanation.reason && (
            <div className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 space-y-1.5">
              <div className="font-semibold text-violet-300">Why These Challenges Were Connected</div>
              <p className="text-slate-200">{match.explanation.reason}</p>
              {match.explanation.shared_problem && (
                <p className="text-slate-300">
                  <strong>Shared Problem:</strong> {match.explanation.shared_problem}
                </p>
              )}
              {(match.explanation.important_differences?.length || 0) > 0 && (
                <p className="text-amber-200">
                  <strong>Key Differences:</strong> {match.explanation.important_differences!.join("; ")}
                </p>
              )}
              {(match.explanation.uncertain_interpretations?.length || 0) > 0 && (
                <p className="text-slate-400">
                  <strong>Uncertainties:</strong> {match.explanation.uncertain_interpretations!.join("; ")}
                </p>
              )}
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/80 text-slate-300">
                <tr>
                  <th className="px-3 py-2 border-b border-slate-800">Dimension</th>
                  <th className="px-3 py-2 border-b border-slate-800">Your Challenge</th>
                  <th className="px-3 py-2 border-b border-slate-800">Existing Challenge</th>
                  <th className="px-3 py-2 border-b border-slate-800">Comparison</th>
                </tr>
              </thead>
              <tbody>
                {match.comparison_rows.map((r) => {
                  const badge = STATUS_BADGE[r.status];
                  return (
                    <tr key={r.dimension} className="border-b border-slate-800/60">
                      <td className="px-3 py-2 font-medium text-slate-200">{r.dimension}</td>
                      <td className="px-3 py-2 text-slate-300">{r.source_value}</td>
                      <td className="px-3 py-2 text-slate-300">{r.target_value}</td>
                      <td className="px-3 py-2">
                        <StatusBadge label={badge.label} variant={badge.variant} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
            <div className="font-medium text-slate-200">Relationship Feedback &amp; Collaboration</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void sendFeedback("relevant")}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
              >
                <ThumbsUp className="w-3 h-3 text-emerald-400" /> Relevant
              </button>
              <button
                type="button"
                onClick={() => void sendFeedback("related_not_duplicate")}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                Related, Not Duplicate
              </button>
              <button
                type="button"
                onClick={() => void sendFeedback("incorrect_duplicate")}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
              >
                <ThumbsDown className="w-3 h-3 text-rose-400" /> Incorrect Duplicate
              </button>
              <button
                type="button"
                onClick={() => void sendFeedback("relevant", "saved")}
                className="px-2.5 py-1 rounded bg-indigo-700/80 hover:bg-indigo-600 text-white inline-flex items-center gap-1"
              >
                <Bookmark className="w-3 h-3" /> Save Challenge
              </button>
              <button
                type="button"
                onClick={() => void sendFeedback("useful_collaboration", "collaboration_requested")}
                className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white inline-flex items-center gap-1"
              >
                <Handshake className="w-3 h-3" /> Express Collaboration Interest
              </button>
            </div>
            {feedbackSent && <div className="text-emerald-300 text-[11px]">{feedbackSent}</div>}
            {feedbackErr && <div className="text-rose-300 text-[11px]">{feedbackErr}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
