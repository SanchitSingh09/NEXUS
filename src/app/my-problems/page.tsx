"use client";

import React from "react";
import Link from "next/link";
import { PlusCircle, Trash2, FileText, ArrowRight } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { useI18n } from "@/components/i18n/I18nProvider";
import { localiseDomain, localiseUrgency } from "@/lib/i18n/domain-labels";
import { StatusBadge } from "@/components/ui/GlassPrimitives";

type Problem = {
  id: string;
  title: string;
  description: string;
  urgency: string;
  status: string;
  visibility: string;
  createdAt: string;
  domain?: { slug: string; name: string } | null;
};

export default function MyProblemsPage() {
  const { t } = useI18n();
  const { user, showToast } = useAuth();
  const { data, loading, error, refetch } = useApiQuery<Problem[]>(
    user ? "/problems?mine=true&limit=50" : null
  );

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/problems/${id}`);
      showToast("Challenge deleted.", "info");
      refetch();
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Delete failed.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {t("dash.myChallenges")}
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Manage and track the societal challenges you have submitted.
          </p>
        </div>
        <Link
          href="/problems/new"
          className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors self-start shrink-0 whitespace-nowrap"
        >
          <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          {t("myProblems.newChallenge")}
        </Link>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 animate-pulse h-24" />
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
      ) : !data || data.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-10 text-center space-y-3">
          <FileText className="w-8 h-8 text-slate-500 mx-auto" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">{t("myProblems.emptyTitle")}</h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            {t("myProblems.emptyDesc")}
          </p>
          <div className="pt-2">
            <Link
              href="/problems/new"
              className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"
            >
              <PlusCircle className="w-4 h-4" aria-hidden="true" />
              {t("problems.submitChallenge")}
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {data.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-slate-800 bg-slate-900/60 hover:border-slate-700 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors"
            >
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge label={p.status.replace("_", " ")} variant="info" />
                  <StatusBadge label={localiseUrgency(p.urgency, t)} variant="neutral" />
                  <StatusBadge label={p.visibility} variant="neutral" />
                  {p.domain && (
                    <span className="text-xs text-indigo-300 font-medium">
                      {localiseDomain(p.domain.slug, p.domain.name, t)}
                    </span>
                  )}
                  <span className="text-xs text-slate-500">
                    Submitted {new Date(p.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <Link
                  href={`/problems/${p.id}`}
                  className="block text-base font-semibold text-white hover:text-indigo-300 transition-colors"
                >
                  {p.title}
                </Link>
                <p className="text-sm text-slate-300 line-clamp-2">{p.description}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                <Link
                  href={`/problems/${p.id}`}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-700 bg-slate-950/60 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
                >
                  Manage
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={() => handleDelete(p.id)}
                  aria-label={`Delete ${p.title}`}
                  className="inline-flex items-center justify-center h-9 w-9 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-950/60 transition-colors"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
