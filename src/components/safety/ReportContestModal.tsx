"use client";

import React, { useState } from "react";
import { Flag, X } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";

export function ReportContestModal({
  mode,
  entityId,
  entityType = "match",
  onClose,
  onSubmitted,
}: {
  mode: "contest" | "report" | null;
  entityId: string | null;
  entityType?: "problem" | "profile" | "message" | "match" | "team_proposal";
  onClose: () => void;
  onSubmitted?: () => void;
}) {
  const [reason, setReason] = useState("irrelevant_expertise");
  const [category, setCategory] = useState("inaccurate_match");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!mode || !entityId) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (mode === "contest") {
        await apiClient.post("/contests", {
          matchId: entityId,
          reasonCode: reason,
          description,
        });
      } else {
        await apiClient.post("/reports", {
          entityType,
          entityId,
          category,
          description,
        });
      }
      onSubmitted?.();
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-4 text-slate-100"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Flag className="w-4 h-4 text-rose-400" />
            {mode === "contest" ? "Contest Match Decision" : "Report Safety / Quality Issue"}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode === "contest" ? (
          <label className="block space-y-1 text-xs">
            <span className="text-slate-300">Reason</span>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
            >
              <option value="irrelevant_expertise">Irrelevant expertise</option>
              <option value="outdated_profile">Outdated profile</option>
              <option value="missing_citation">Missing or weak citation</option>
              <option value="fairness_concern">Fairness concern</option>
              <option value="other">Other</option>
            </select>
          </label>
        ) : (
          <label className="block space-y-1 text-xs">
            <span className="text-slate-300">Category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
            >
              <option value="inaccurate_match">Inaccurate match</option>
              <option value="harmful_content">Harmful content</option>
              <option value="privacy">Privacy / PII concern</option>
              <option value="bias">Bias / Fairness</option>
              <option value="other">Other</option>
            </select>
          </label>
        )}

        <label className="block space-y-1 text-xs">
          <span className="text-slate-300">Details (min 5 characters)</span>
          <textarea
            required
            minLength={5}
            maxLength={1000}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what looks wrong or unsafe..."
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
          />
        </label>

        {error && <p className="text-xs text-rose-400">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs">
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-medium"
          >
            {submitting ? "Submitting..." : "Submit"}
          </button>
        </div>
      </form>
    </div>
  );
}
