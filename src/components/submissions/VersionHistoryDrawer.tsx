"use client";

import React, { useState } from "react";
import { History, RotateCcw, X } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { StatusBadge } from "@/components/ui/GlassPrimitives";

export type DraftRevisionItem = {
  id: string;
  versionNumber: number;
  actorType: string;
  operationType: string;
  title: string;
  description: string;
  createdAt: string;
};

export function VersionHistoryDrawer({
  submissionId,
  revisions,
  onRestored,
}: {
  submissionId: string | null;
  revisions: DraftRevisionItem[];
  onRestored: (restored: { title: string; description: string; draftState?: Record<string, unknown> | null; draftVersion: number }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!submissionId) return null;

  const handleRestore = async (revId: string) => {
    setRestoringId(revId);
    setErrorMsg(null);
    try {
      const res = await apiClient.post<{
        title: string;
        description: string;
        draftState?: Record<string, unknown> | null;
        draftVersion: number;
      }>(`/submissions/${submissionId}/revisions/${revId}/restore`, {});
      onRestored(res.data);
      setOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not restore this version.");
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
      >
        <History className="w-3.5 h-3.5 text-violet-300" />
        Version History ({revisions.length})
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Draft Version History"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-violet-300" />
                <h2 className="text-sm font-semibold text-white">Draft Version History</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close version history"
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Restoring a previous snapshot automatically preserves your current version as a new revision first.
            </p>

            {errorMsg && (
              <div className="text-xs text-rose-200 bg-rose-950/60 border border-rose-500/40 rounded-lg px-3 py-2">
                {errorMsg}
              </div>
            )}

            <div className="overflow-y-auto space-y-2 pr-1">
              {revisions.length === 0 ? (
                <div className="text-xs text-slate-400 py-6 text-center">No saved revisions yet.</div>
              ) : (
                revisions.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">v{r.versionNumber}</span>
                        <StatusBadge label={r.operationType.replaceAll("_", " ")} variant="info" />
                        <span className="text-[11px] text-slate-400">
                          {new Date(r.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={restoringId === r.id}
                        onClick={() => void handleRestore(r.id)}
                        className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-[11px] inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {restoringId === r.id ? "Restoring..." : "Restore"}
                      </button>
                    </div>
                    <div className="font-medium text-slate-200 truncate">{r.title}</div>
                    <div className="text-[11px] text-slate-400 line-clamp-2">{r.description}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
