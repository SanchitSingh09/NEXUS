"use client";

import React, { useEffect, useState } from "react";
import { Power } from "lucide-react";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type RunRow = {
  id: string;
  status: string;
  goal: string;
  stepsCount: number;
  toolCallsCount: number;
  loopBreak: boolean;
  llmTokensIn: number;
  llmTokensOut: number;
  agentImpl: string;
};

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export function AdminAgentTracesPanel() {
  const [enabled, setEnabled] = useState(true);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [selectedTrace, setSelectedTrace] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    fetch("/api/v1/admin/assistant")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.data) {
          setEnabled(Boolean(j.data.enabled));
          setRuns(j.data.runs ?? []);
        }
      });
  }, []);

  const toggleKillSwitch = async () => {
    const res = await fetch("/api/v1/admin/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfToken() },
      body: JSON.stringify({ enabled: !enabled }),
    });
    if (res.ok) {
      const j = await res.json();
      setEnabled(Boolean(j.data?.enabled));
    }
  };

  const openTrace = async (runId: string) => {
    const res = await fetch(`/api/v1/admin/assistant/runs/${runId}/trace`);
    if (res.ok) {
      const j = await res.json();
      setSelectedTrace(j.data);
    }
  };

  const loopBreaks = runs.filter((r) => r.loopBreak).length;
  const doneCount = runs.filter((r) => r.status === "done").length;

  return (
    <GlassCard className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Agent Traces &amp; Kill Switch</h2>
          <p className="text-xs text-slate-300">
            Total runs: {runs.length} · Done: {doneCount} · Loop breaks: {loopBreaks}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void toggleKillSwitch()}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium ${
            enabled ? "bg-rose-600 text-white" : "bg-emerald-600 text-white"
          }`}
        >
          <Power className="w-3.5 h-3.5" />
          {enabled ? "Disable Assistant (Kill Switch)" : "Enable Assistant"}
        </button>
      </div>

      <div className="space-y-2">
        {runs.map((r) => (
          <div
            key={r.id}
            onClick={() => void openTrace(r.id)}
            className="p-3 rounded-xl bg-slate-900/60 border border-slate-700 text-xs flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:border-indigo-400"
          >
            <div className="space-y-0.5">
              <p className="text-white font-medium">{r.goal}</p>
              <p className="text-slate-400">
                Impl: {r.agentImpl} · Steps: {r.stepsCount} · Tools: {r.toolCallsCount} · Tokens: {r.llmTokensIn + r.llmTokensOut}
              </p>
            </div>
            <StatusBadge label={r.status} variant={r.status === "done" ? "success" : "warning"} />
          </div>
        ))}
      </div>

      {selectedTrace && (
        <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-cyan-200 overflow-x-auto max-h-96">
          {JSON.stringify(selectedTrace, null, 2)}
        </pre>
      )}
    </GlassCard>
  );
}
