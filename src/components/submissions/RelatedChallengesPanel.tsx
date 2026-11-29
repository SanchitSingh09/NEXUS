"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, GitCompare, Loader2, Search } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { StatusBadge } from "@/components/ui/GlassPrimitives";
import { ChallengeComparisonModal, type SimilarChallengeMatch } from "./ChallengeComparisonModal";

const REL_VARIANT: Record<string, "danger" | "warning" | "info" | "success" | "neutral"> = {
  potential_duplicate: "danger",
  closely_related: "warning",
  complementary: "success",
  broadly_associated: "info",
  insufficient_evidence: "neutral",
};

export function RelatedChallengesPanel({
  mode = "presubmit",
  sourceProblemId,
  title,
  description,
  domain,
  subdomain,
  geography,
  stakeholders,
  requiredSkills,
  sdgTags,
  desiredOutcome,
}: {
  mode?: "presubmit" | "detail";
  sourceProblemId?: string | null;
  title: string;
  description: string;
  domain?: string;
  subdomain?: string;
  geography?: string;
  stakeholders?: string[];
  requiredSkills?: string[];
  sdgTags?: number[];
  desiredOutcome?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [matches, setMatches] = useState<SimilarChallengeMatch[]>([]);
  const [comparingMatch, setComparingMatch] = useState<SimilarChallengeMatch | null>(null);

  const runCheck = async () => {
    if (description.trim().length < 15) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.post<{ matches: SimilarChallengeMatch[] }>("/problems/similar", {
        sourceProblemId: sourceProblemId || null,
        title,
        description,
        domain: domain || null,
        subdomain: subdomain || null,
        geography: geography || null,
        stakeholders: stakeholders || [],
        requiredSkills: requiredSkills || [],
        sdgTags: sdgTags || [],
        desiredOutcome: desiredOutcome || null,
      });
      setMatches(res.data.matches || []);
      setChecked(true);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Similar challenge search is temporarily unavailable. You can still submit your challenge."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (mode !== "detail" || !sourceProblemId) return;
    void apiClient
      .get<
        Array<{
          relationshipId: string;
          targetProblemId: string;
          title: string;
          shortDescription: string;
          domain: string | null;
          geography: string | null;
          relationshipType: string;
          explanation: SimilarChallengeMatch["explanation"];
          comparisonRows: SimilarChallengeMatch["comparison_rows"];
          createdAt: string;
        }>
      >(`/problems/${sourceProblemId}/related`)
      .then((res) => {
        if (res.data?.length) {
          setMatches(
            res.data.map((r) => ({
              relationship_id: r.relationshipId,
              target_problem_id: r.targetProblemId,
              title: r.title,
              short_description: r.shortDescription,
              domain: r.domain,
              geography: r.geography,
              relationship_type: r.relationshipType,
              explanation: r.explanation || {},
              comparison_rows: r.comparisonRows || [],
              created_at: r.createdAt,
            }))
          );
          setChecked(true);
        }
      })
      .catch(() => {});
  }, [mode, sourceProblemId]);

  return (
    <div className="p-4 rounded-xl bg-slate-950/70 border border-indigo-500/30 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-white">Related Challenges &amp; Collaboration Discovery</h3>
          <p className="text-[11px] text-slate-400">
            Check whether similar or complementary challenges already exist before submitting. Similarity never blocks
            submission.
          </p>
        </div>
        <button
          type="button"
          disabled={loading || description.trim().length < 15}
          onClick={() => void runCheck()}
          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          {loading ? "Checking..." : checked ? "Recheck Related Challenges" : "Check Similar Challenges"}
        </button>
      </div>

      {errorMsg && (
        <div className="text-xs text-amber-200 bg-amber-950/50 border border-amber-500/40 rounded-lg px-3 py-2">
          {errorMsg}
        </div>
      )}

      {checked && matches.length === 0 && !errorMsg && (
        <div className="text-xs text-slate-300 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2.5">
          No closely related challenges found among authorized submissions. Your challenge appears distinct.
        </div>
      )}

      {matches.length > 0 && (
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-violet-200">Related Challenges Found ({matches.length})</div>
          {matches.map((m) => (
            <div key={m.target_problem_id} className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold text-white">{m.title}</div>
                  <div className="text-[11px] text-slate-400">
                    {m.domain || "General"} {m.geography ? `· ${m.geography}` : ""}{" "}
                    {m.created_at ? `· ${new Date(m.created_at).toLocaleDateString()}` : ""}
                    {m.is_demonstration ? " · Demonstration Record" : ""}
                  </div>
                </div>
                <StatusBadge
                  label={m.relationship_type.replaceAll("_", " ")}
                  variant={REL_VARIANT[m.relationship_type] || "info"}
                />
              </div>

              <p className="text-slate-300 text-[11px]">{m.short_description}</p>

              {m.explanation.reason && (
                <div className="text-[11px] text-slate-300">
                  <strong className="text-violet-300">Why recommended:</strong> {m.explanation.reason}
                </div>
              )}
              {(m.explanation.important_differences?.length || 0) > 0 && (
                <div className="text-[11px] text-amber-200">
                  <strong>Key differences:</strong> {m.explanation.important_differences!.slice(0, 2).join("; ")}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setComparingMatch(m)}
                  className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white text-[11px] inline-flex items-center gap-1"
                >
                  <GitCompare className="w-3 h-3" /> Compare Challenges
                </button>
                <Link
                  href={`/problems/${m.target_problem_id}`}
                  target="_blank"
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] inline-flex items-center gap-1"
                >
                  View Challenge <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {comparingMatch && (
        <ChallengeComparisonModal
          sourceTitle={title}
          match={comparingMatch}
          onClose={() => setComparingMatch(null)}
        />
      )}
    </div>
  );
}
