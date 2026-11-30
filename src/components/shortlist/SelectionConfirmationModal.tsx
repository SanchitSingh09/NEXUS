"use client";

import React from "react";
import { CheckCircle2, AlertTriangle, X } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassPrimitives";

type SelectionConfirmationModalProps = {
  candidateName: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
};

export function SelectionConfirmationModal({
  candidateName,
  onConfirm,
  onCancel,
  loading = false,
}: SelectionConfirmationModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <GlassCard className="w-full max-w-lg p-6 space-y-5 border-amber-500/30 shadow-2xl bg-slate-900/95">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-100">Confirm Candidate Selection</h3>
              <p className="text-xs text-slate-400">Marking {candidateName} as &quot;Selected&quot;</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700/60 text-xs text-slate-300 space-y-2.5">
          <div className="flex items-center gap-2 text-amber-300 font-medium">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>Internal Evaluation Decision Notice</span>
          </div>
          <p className="leading-relaxed">
            Marking a candidate as <strong>Selected</strong> indicates that your challenge team has decided to pursue collaboration with this researcher or expert.
          </p>
          <ul className="list-disc pl-5 space-y-1 text-slate-400">
            <li>This action <strong>does not send notifications or emails</strong> to the researcher.</li>
            <li>It <strong>does not create a legal or institutional agreement</strong>.</li>
            <li>Formal outreach and invitations will occur in <strong>Phase 5 (Collaboration Workflow)</strong>.</li>
            <li>You can change this evaluation status at any time without penalty.</li>
          </ul>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 border border-slate-700 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/50 transition-colors flex items-center gap-1.5"
          >
            {loading ? "Saving..." : "Confirm Selection"}
          </button>
        </div>
      </GlassCard>
    </div>
  );
}
