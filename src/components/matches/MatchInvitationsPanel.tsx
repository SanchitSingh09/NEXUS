"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, XCircle } from "lucide-react";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type Invitation = {
  id: string;
  status: string;
  explanationStatus: string;
  problem: {
    id: string;
    title: string;
    description: string;
    urgency: string;
    domain?: { name: string } | null;
  };
  rationale?: {
    fit_summary?: string;
    claims?: Array<{ text: string }>;
  } | null;
};

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export function MatchInvitationsPanel() {
  const [items, setItems] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/v1/matches/invitations")
      .then((r) => (r.ok ? r.json() : { data: { items: [] } }))
      .then((j) => setItems(j.data?.items ?? []))
      .finally(() => setLoading(false));
  }, []);

  const respond = async (id: string, status: "accepted" | "rejected") => {
    const res = await fetch(`/api/v1/matches/${id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": getCsrfToken(),
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, status } : it)));
    }
  };

  if (loading || items.length === 0) return null;

  return (
    <GlassCard className="space-y-4">
      <h2 className="text-lg font-semibold text-white">Match Invitations</h2>
      <div className="space-y-3">
        {items.map((inv) => (
          <div key={inv.id} className="p-4 rounded-xl bg-slate-900/50 border border-slate-700/60 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href={`/problems/${inv.problem.id}`} className="text-sm font-semibold text-indigo-300 hover:underline">
                {inv.problem.title}
              </Link>
              <StatusBadge label={inv.status} variant={inv.status === "accepted" ? "success" : "neutral"} />
            </div>
            {inv.rationale?.fit_summary && <p className="text-xs text-slate-200">{inv.rationale.fit_summary}</p>}
            {inv.rationale?.claims && inv.rationale.claims.length > 0 && (
              <ul className="list-disc list-inside text-xs text-slate-300 space-y-0.5">
                {inv.rationale.claims.map((c, idx) => (
                  <li key={idx}>{c.text}</li>
                ))}
              </ul>
            )}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => void respond(inv.id, "accepted")}
                disabled={inv.status === "accepted"}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600/80 text-white text-xs disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Accept
              </button>
              <button
                type="button"
                onClick={() => void respond(inv.id, "rejected")}
                disabled={inv.status === "rejected"}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-800 text-slate-200 text-xs disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                Decline
              </button>
            </div>
          </div>
        ))}
      </div>
    </GlassCard>
  );
}
