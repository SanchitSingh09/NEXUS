"use client";

import React, { useEffect, useState } from "react";
import { UserPlus, CheckCircle2, Clock, X, Send } from "lucide-react";

type CollabStatus = "none" | "pending" | "accepted" | "rejected" | "revoked";

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export function CollaborationRequestButton({
  problemId,
  problemTitle,
}: {
  problemId: string;
  problemTitle: string;
}) {
  const [status, setStatus] = useState<CollabStatus | "loading">("loading");
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [roleSuggestion, setRoleSuggestion] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/v1/problems/${problemId}/collaborate`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.data?.status) {
          setStatus(data.data.status as CollabStatus);
        } else {
          setStatus("none");
        }
      })
      .catch(() => setStatus("none"));
  }, [problemId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch(`/api/v1/problems/${problemId}/collaborate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": getCsrfToken(),
        },
        body: JSON.stringify({
          message: message.trim() || undefined,
          roleSuggestion: roleSuggestion.trim() || undefined,
        }),
      });

      if (res.ok) {
        setStatus("pending");
        setIsOpen(false);
      } else {
        const err = await res.json().catch(() => ({}));
        setFeedback(err.error?.message || "Failed to submit request.");
      }
    } catch {
      setFeedback("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (status === "loading") {
    return (
      <div className="h-9 w-full rounded-lg bg-slate-800/50 animate-pulse" />
    );
  }

  if (status === "accepted") {
    return (
      <div className="w-full flex items-center justify-center gap-2 p-2 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-emerald-200 text-xs">
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        <span className="font-medium">Active Collaborator</span>
      </div>
    );
  }

  if (status === "pending") {
    return (
      <div className="w-full flex items-center justify-center gap-2 p-2 rounded-lg bg-amber-950/40 border border-amber-500/30 text-amber-200 text-xs">
        <Clock className="w-4 h-4 text-amber-400 shrink-0" />
        <span>Collaboration Request Pending</span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
      >
        <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
        Express Collaboration Interest
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="collab-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="collab-modal-title" className="text-base font-semibold text-white">
                Request to Collaborate
              </h3>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-white"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300">
              Send a note to the submitter of{" "}
              <span className="font-semibold text-indigo-300">
                &ldquo;{problemTitle}&rdquo;
              </span>{" "}
              indicating how your expertise aligns with this challenge.
            </p>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="role-suggestion"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Proposed Role / Expertise (Optional)
                </label>
                <input
                  id="role-suggestion"
                  type="text"
                  value={roleSuggestion}
                  onChange={(e) => setRoleSuggestion(e.target.value)}
                  placeholder="e.g. Environmental Data Analyst, Field Hydrologist"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-700 bg-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label
                  htmlFor="collab-message"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Message to Challenge Lead
                </label>
                <textarea
                  id="collab-message"
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Introduce your background, relevant past publications/projects, and how you would like to contribute..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-700 bg-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {feedback && (
                <div role="alert" className="text-xs text-rose-300 p-2 rounded bg-rose-950/50 border border-rose-800">
                  {feedback}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-medium text-white transition-colors"
                >
                  <Send className="w-3 h-3" />
                  {submitting ? "Sending..." : "Send Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
