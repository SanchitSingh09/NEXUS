"use client";

import React, { useEffect, useState, use, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, AlertCircle, RefreshCw } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassPrimitives";
import { apiClient } from "@/lib/api/client";
import { CandidateComparisonView } from "@/components/shortlist/CandidateComparisonView";
import { ComparisonResult } from "@/lib/research/candidate-comparison";

export default function ProblemComparePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: problemId } = use(params);
  const searchParams = useSearchParams();
  const rawCandidates = searchParams.get("candidates") || searchParams.get("profileIds") || "";

  const [data, setData] = useState<ComparisonResult | null>(null);
  const [loading, setLoading] = useState(Boolean(rawCandidates));
  const [error, setError] = useState<string | null>(
    !rawCandidates
      ? "No candidate profile IDs specified for comparison. Select candidates from the challenge shortlist."
      : null
  );

  const fetchComparison = useCallback(() => {
    if (!rawCandidates) return;
    setLoading(true);
    setError(null);

    apiClient
      .get<ComparisonResult>(`/problems/${problemId}/comparison?profileIds=${rawCandidates}`)
      .then((res) => {
        setData(res.data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load candidate comparison");
        setLoading(false);
      });
  }, [problemId, rawCandidates]);

  useEffect(() => {
    if (!rawCandidates) return;
    let active = true;

    apiClient
      .get<ComparisonResult>(`/problems/${problemId}/comparison?profileIds=${rawCandidates}`)
      .then((res) => {
        if (active) {
          setData(res.data);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load candidate comparison");
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [problemId, rawCandidates]);

  const handleStatusChange = async (shortlistItemId: string, newStatus: string) => {
    try {
      await apiClient.patch(`/shortlists/items/${shortlistItemId}/status`, { status: newStatus });
      fetchComparison();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to update status");
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Back Link */}
      <div>
        <Link
          href={`/problems/${problemId}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Challenge Details</span>
        </Link>
      </div>

      {loading ? (
        <div className="py-24 text-center text-xs text-slate-400 space-y-3">
          <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin mx-auto" />
          <div>Synthesizing side-by-side multi-dimensional comparison...</div>
        </div>
      ) : error ? (
        <GlassCard className="p-8 text-center space-y-4 border-red-500/30">
          <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
          <div className="text-sm font-semibold text-red-300">{error}</div>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href={`/problems/${problemId}`}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              Return to Challenge
            </Link>
            <button
              type="button"
              onClick={fetchComparison}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        </GlassCard>
      ) : data ? (
        <CandidateComparisonView data={data} onStatusChange={handleStatusChange} />
      ) : null}
    </div>
  );
}
