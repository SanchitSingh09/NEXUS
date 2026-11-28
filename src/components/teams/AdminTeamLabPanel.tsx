"use client";

import React, { useEffect, useState } from "react";
import { Power } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassPrimitives";

type AlertRow = { profile_id: string; proposals: number; share: number };

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export function AdminTeamLabPanel() {
  const [enabled, setEnabled] = useState(true);
  const [totalProps, setTotalProps] = useState(0);
  const [alerts, setAlerts] = useState<AlertRow[]>([]);

  useEffect(() => {
    fetch("/api/v1/admin/teams")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.data) {
          setEnabled(Boolean(j.data.enabled));
          setTotalProps(Number(j.data.total_proposals ?? 0));
          setAlerts(j.data.concentration_alerts ?? []);
        }
      });
  }, []);

  const toggleKillSwitch = async () => {
    const res = await fetch("/api/v1/admin/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfToken() },
      body: JSON.stringify({ enabled: !enabled }),
    });
    if (res.ok) {
      const j = await res.json();
      setEnabled(Boolean(j.data?.enabled));
    }
  };

  return (
    <GlassCard className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Team Lab &amp; Fairness Concentration Guard</h2>
          <p className="text-xs text-slate-300">Recent proposals analysed: {totalProps}</p>
        </div>
        <button
          type="button"
          onClick={() => void toggleKillSwitch()}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium ${
            enabled ? "bg-rose-600 text-white" : "bg-emerald-600 text-white"
          }`}
        >
          <Power className="w-3.5 h-3.5" />
          {enabled ? "Disable Multi-Agent Team Builder" : "Enable Team Builder"}
        </button>
      </div>

      {alerts.length === 0 ? (
        <p className="text-xs text-emerald-300">No star-candidate concentration alerts (&gt;30% proposal share).</p>
      ) : (
        <div className="space-y-2">
          {alerts.map((a) => (
            <div key={a.profile_id} className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200">
              Profile {a.profile_id} appeared in {a.proposals} proposals ({Math.round(a.share * 100)}% share)
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  );
}
