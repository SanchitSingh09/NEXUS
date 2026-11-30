"use client";

import React, { useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type TeamInvite = {
  id: string;
  problemTitle: string;
  subProblemLabel?: string | null;
  hoursPerWeek: number;
  startWeek: number;
  endWeek: number;
  status: string;
};

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export function TeamInvitationsPanel({ initialInvites }: { initialInvites?: TeamInvite[] }) {
  const [invites, setInvites] = useState<TeamInvite[]>(initialInvites || []);
  const [loading, setLoading] = useState(initialInvites === undefined);
  const [reason, setReason] = useState("capacity");

  React.useEffect(() => {
    if (initialInvites !== undefined) return;
    fetch("/api/v1/teams/invitations")
      .then((r) => (r.ok ? r.json() : { data: { items: [] } }))
      .then((j) => setInvites(j.data?.items ?? []))
      .catch(() => setInvites([]))
      .finally(() => setLoading(false));
  }, [initialInvites]);

  if (loading || invites.length === 0) return null;

  const respond = async (id: string, action: "accept" | "decline") => {
    const res = await fetch(`/api/v1/teams/members/${id}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfToken() },
      body: JSON.stringify({ action, reason: action === "decline" ? reason : "" }),
    });
    if (res.ok) {
      setInvites((prev) => prev.map((it) => (it.id === id ? { ...it, status: action === "accept" ? "accepted" : "declined" } : it)));
    }
  };

  return (
    <GlassCard className="space-y-3">
      <h2 className="text-lg font-semibold text-white">Team Invitations</h2>
      {invites.map((inv) => (
        <div key={inv.id} className="p-3.5 rounded-xl bg-slate-900/50 border border-slate-700 text-xs space-y-2">
          <div className="flex justify-between items-center">
            <span className="font-semibold text-white">{inv.problemTitle}</span>
            <StatusBadge label={inv.status} variant={inv.status === "accepted" ? "success" : "neutral"} />
          </div>
          <p className="text-slate-300">
            Sub-problem: {inv.subProblemLabel || "Assigned role"} · {inv.hoursPerWeek}h/wk · Weeks {inv.startWeek}–{inv.endWeek}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void respond(inv.id, "accept")}
              disabled={inv.status === "accepted"}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600/80 text-white disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Accept
            </button>
            <select
              aria-label="Decline reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="px-2 py-1 rounded bg-slate-800 text-slate-200 border border-slate-700"
            >
              <option value="capacity">Insufficient capacity</option>
              <option value="timing">Schedule conflict</option>
              <option value="scope">Outside expertise</option>
            </select>
            <button
              type="button"
              onClick={() => void respond(inv.id, "decline")}
              disabled={inv.status === "declined"}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 text-slate-200 disabled:opacity-50"
            >
              <XCircle className="w-3.5 h-3.5" />
              Decline
            </button>
          </div>
        </div>
      ))}
    </GlassCard>
  );
}
