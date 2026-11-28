"use client";

import React from "react";
import Link from "next/link";
import { PlusCircle, Trash2 } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { useI18n } from "@/components/i18n/I18nProvider";
import { localiseUrgency } from "@/lib/i18n/domain-labels";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

type Problem = {
  id: string;
  title: string;
  description: string;
  urgency: string;
  status: string;
  visibility: string;
  createdAt: string;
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
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white">{t("dash.myChallenges")}</h1>
          <p className="text-sm text-slate-300 mt-1">{t("myProblems.subheading")}</p>
        </div>
        <Link
          href="/problems/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
        >
          <PlusCircle className="w-4 h-4" aria-hidden="true" />
          {t("myProblems.newChallenge")}
        </Link>
      </div>

      <StateView
        loading={loading}
        error={error}
        data={data}
        isEmpty={data?.length === 0}
        onRetry={refetch}
        emptyTitle={t("myProblems.emptyTitle")}
        emptyDescription={t("myProblems.emptyDesc")}
        emptyAction={
          <Link href="/problems/new" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">
            {t("problems.submitChallenge")}
          </Link>
        }
      >
        {(items) => (
          <div className="space-y-4">
            {items.map((p) => (
              <GlassCard key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge label={p.status.replace("_", " ")} variant="info" />
                    <StatusBadge label={localiseUrgency(p.urgency, t)} variant="neutral" />
                    <StatusBadge label={p.visibility} variant="neutral" />
                  </div>
                  <Link href={`/problems/${p.id}`} className="block text-lg font-semibold text-white hover:text-indigo-300">
                    {p.title}
                  </Link>
                  <p className="text-sm text-slate-300 line-clamp-2">{p.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(p.id)}
                  aria-label={`Delete ${p.title}`}
                  className="self-start sm:self-center p-2.5 rounded-xl border border-rose-500/40 text-rose-300 hover:bg-rose-950/60"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </GlassCard>
            ))}
          </div>
        )}
      </StateView>
    </div>
  );
}
