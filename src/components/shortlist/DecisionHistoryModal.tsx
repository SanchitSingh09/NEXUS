"use client";

import React, { useEffect, useState } from "react";
import { History, X } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassPrimitives";
import { apiClient } from "@/lib/api/client";

type DecisionLogItem = {
  id: string;
  action: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  previousStatus: string | null;
  newStatus: string | null;
  meta: Record<string, unknown> | null;
  createdAt: string;
};

type DecisionHistoryModalProps = {
  shortlistItemId: string;
  candidateName: string;
  onClose: () => void;
};

export function DecisionHistoryModal({
  shortlistItemId,
  candidateName,
  onClose,
}: DecisionHistoryModalProps) {
  const [logs, setLogs] = useState<DecisionLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function fetchLogs() {
      try {
        const res = await apiClient.get<DecisionLogItem[]>(`/shortlists/items/${shortlistItemId}/history`);
        if (mounted) {
          setLogs(res.data);
          setLoading(false);
        }
      } catch (err: unknown) {
        if (mounted) {
          setError(err instanceof Error ? err.message : "Failed to load decision history");
          setLoading(false);
        }
      }
    }
    fetchLogs();
    return () => {
      mounted = false;
    };
  }, [shortlistItemId]);

  const getActionBadge = (action: string) => {
    switch (action) {
      case "added":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/30">Added to Shortlist</span>;
      case "selected":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">Candidate Selected</span>;
      case "deselected":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/30">Not Selected</span>;
      case "status_changed":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">Status Changed</span>;
      case "note_added":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/30">Note Recorded</span>;
      case "assessment_recorded":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/30">Assessment Saved</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">{action}</span>;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <GlassCard className="w-full max-w-lg max-h-[85vh] flex flex-col p-6 space-y-5 border-slate-700/60 shadow-2xl bg-slate-900/95 overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-100">Evaluation Decision History</h3>
              <p className="text-xs text-slate-400">Candidate: {candidateName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Timeline */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1 min-h-[200px]">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading decision history...</div>
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">No decision activity recorded yet.</div>
          ) : (
            <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-800">
              {logs.map((log) => (
                <div key={log.id} className="relative space-y-1 text-xs">
                  <div className="absolute -left-6 top-0.5 w-3 h-3 rounded-full bg-slate-700 border-2 border-slate-900" />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {getActionBadge(log.action)}
                      <span className="font-medium text-slate-300">{log.actorName}</span>
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {new Date(log.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>

                  {(log.previousStatus || log.newStatus) && (
                    <div className="text-[11px] text-slate-400 pl-1">
                      Status:{" "}
                      <span className="line-through text-slate-500">
                        {log.previousStatus?.replace("_", " ") || "none"}
                      </span>{" "}
                      &rarr;{" "}
                      <span className="text-slate-200 font-medium capitalize">
                        {log.newStatus?.replace("_", " ")}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 border border-slate-700 transition-colors"
          >
            Close
          </button>
        </div>
      </GlassCard>
    </div>
  );
}
