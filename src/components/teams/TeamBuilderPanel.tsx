"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, Play, Users, X } from "lucide-react";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type TeamProposal = {
  id: string;
  version: number;
  status: string;
  totalScore: number;
  summary?: string | null;
  allocatorUsed: string;
  negotiationRounds: number;
  relaxationsApplied: string[];
  weightsVersion: string;
  members: Array<{
    profile_id: string;
    profile_type: string;
    role: string;
    hours_per_week: number;
    start_week: number;
    end_week: number;
    score: number;
  }>;
  subProblems: Array<{
    id: string;
    label: string;
    assigned: boolean;
    lead_profile_id?: string | null;
    status: string;
    reason?: string;
  }>;
  coverage: {
    required_skills: Record<string, string[]>;
    uncovered_skills: string[];
    coverage_ratio: number;
  };
  timeline: {
    weeks_total: number;
    critical_path: string[];
    schedule: Array<{ sub_problem_id: string; label: string; start_week: number; end_week: number }>;
  };
  risks: Array<{ severity: string; code: string; message: string; suggestion?: string }>;
};

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export function TeamBuilderPanel({ problemId }: { problemId: string }) {
  const [proposals, setProposals] = useState<TeamProposal[]>([]);
  const [strategy, setStrategy] = useState("greedy_repair");
  const [maxTeamSize, setMaxTeamSize] = useState(5);
  const [running, setRunning] = useState(false);
  const [stageText, setStageText] = useState("");
  const [banner, setBanner] = useState<string | null>(null);
  const [showDrawer, setShowDrawer] = useState(false);

  useEffect(() => {
    fetch(`/api/v1/problems/${problemId}/team-runs`)
      .then((r) => (r.ok ? r.json() : { data: { proposals: [] } }))
      .then((j) => setProposals(j.data?.proposals ?? []))
      .catch(() => {});
  }, [problemId]);

  const active = proposals[0] ?? null;

  const runBuildTeam = async () => {
    setRunning(true);
    setBanner(null);
    setStageText("Problem Analyst decomposing challenge");
    try {
      const res = await fetch(`/api/v1/problems/${problemId}/team-runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfToken() },
        body: JSON.stringify({
          strategy,
          constraints: { max_team_size: maxTeamSize, allowed_relaxations: ["extend_deadline", "reduce_hours"] },
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setBanner(err?.error?.message || "Team builder unavailable.");
        setRunning(false);
        return;
      }
      const j = await res.json();
      const streamUrl = j.data?.stream_url as string;
      const es = new EventSource(streamUrl);
      es.addEventListener("stage", (ev) => {
        const d = JSON.parse((ev as MessageEvent).data);
        setStageText(d.message || d.stage);
      });
      es.addEventListener("proposal_ready", () => {
        fetch(`/api/v1/problems/${problemId}/team-runs`)
          .then((r) => (r.ok ? r.json() : null))
          .then((pj) => pj?.data?.proposals && setProposals(pj.data.proposals));
      });
      es.addEventListener("done", () => {
        es.close();
        setRunning(false);
      });
      es.addEventListener("error", () => {
        es.close();
        setRunning(false);
      });
    } catch {
      setBanner("Network error while building team.");
      setRunning(false);
    }
  };

  const approveProposal = async () => {
    if (!active) return;
    const res = await fetch(`/api/v1/problems/${problemId}/team-runs/proposals/${active.id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfToken() },
      body: JSON.stringify({ expected_version: active.version }),
    });
    if (res.ok) {
      setProposals((prev) => prev.map((p, idx) => (idx === 0 ? { ...p, status: "approved" } : p)));
      setBanner("Proposal approved. Invitations queued for confirmation (nothing has been sent yet).");
    }
  };

  return (
    <GlassCard className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-300" aria-hidden="true" />
            Build Team (Multi-Agent Assembly)
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Decomposes your challenge into sub-problems, scouts candidates concurrently, and resolves capacity conflicts (takes about 20 seconds).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Allocator strategy"
            value={strategy}
            onChange={(e) => setStrategy(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
          >
            <option value="greedy_repair">Greedy + Repair (Default)</option>
            <option value="ilp">Exact ILP</option>
            <option value="hungarian">Hungarian</option>
            <option value="greedy">Greedy</option>
          </select>
          <input
            aria-label="Max team size"
            type="number"
            min={2}
            max={10}
            value={maxTeamSize}
            onChange={(e) => setMaxTeamSize(Number(e.target.value))}
            className="w-16 px-2 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
          />
          <button
            type="button"
            onClick={() => void runBuildTeam()}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            {running ? "Building..." : "Build team"}
          </button>
        </div>
      </div>

      {running && (
        <div aria-live="polite" className="p-3 rounded-xl bg-slate-900/60 border border-indigo-500/30 text-xs text-indigo-200">
          {stageText}
        </div>
      )}

      {banner && (
        <div role="status" className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {active && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusBadge label={`Proposal v${active.version}`} variant="info" />
              <StatusBadge label={active.status} variant={active.status === "approved" ? "success" : "neutral"} />
              <span className="text-xs text-slate-300">Score: {active.totalScore.toFixed(2)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDrawer(true)}
                className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:underline"
              >
                <Info className="w-3.5 h-3.5" />
                How was this team built?
              </button>
              <button
                type="button"
                onClick={() => void approveProposal()}
                disabled={active.status === "approved"}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/80 disabled:opacity-50 text-white text-xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {active.status === "approved" ? "Approved" : "Approve Team"}
              </button>
            </div>
          </div>

          {active.summary && <p className="text-sm text-slate-200">{active.summary}</p>}

          {/* Team Canvas */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {active.subProblems.map((sp) => {
              const member = active.members.find((m) => m.profile_id === sp.lead_profile_id);
              return (
                <div key={sp.id} className="p-3.5 rounded-xl bg-slate-900/50 border border-slate-700/60 space-y-1.5 text-xs">
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-white">{sp.label}</span>
                    <StatusBadge label={sp.status} variant={sp.assigned ? "success" : "warning"} />
                  </div>
                  {member ? (
                    <p className="text-slate-300">
                      Assigned: {member.profile_type} ({member.profile_id.slice(0, 8)}) · {member.hours_per_week}h/wk · Weeks {member.start_week}–{member.end_week}
                    </p>
                  ) : (
                    <p className="text-amber-300">{sp.reason || "Unfilled"}</p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Coverage & Timeline */}
          <div className="p-3 rounded-xl bg-slate-900/40 border border-slate-800 text-xs space-y-2">
            <p className="font-semibold text-white">
              Skill Coverage: {Math.round((active.coverage?.coverage_ratio ?? 0) * 100)}% · Timeline: {active.timeline?.weeks_total ?? 4} weeks
            </p>
            {(active.coverage?.uncovered_skills ?? []).length > 0 && (
              <p className="text-amber-300">Uncovered skills: {active.coverage.uncovered_skills.join(", ")}</p>
            )}
          </div>

          {/* Risks */}
          {active.risks.length > 0 && (
            <div className="space-y-1.5">
              {active.risks.map((r, idx) => (
                <div key={idx} className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-700 text-xs text-slate-300">
                  <span className="font-semibold text-amber-300 uppercase mr-2">[{r.severity}]</span>
                  <span>{r.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showDrawer && active && (
        <div role="dialog" aria-modal="true" aria-label="How this team was built" className="fixed inset-y-0 right-0 w-full max-w-md bg-slate-950/95 border-l border-slate-700 p-6 z-50 overflow-y-auto space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-semibold text-white">How was this team built?</h3>
            <button type="button" onClick={() => setShowDrawer(false)} aria-label="Close drawer" className="p-1 rounded bg-slate-800 text-slate-300">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="text-xs text-slate-300 space-y-2">
            <p>Allocator: {active.allocatorUsed}</p>
            <p>Negotiation rounds: {active.negotiationRounds}</p>
            <p>Weights version: {active.weightsVersion}</p>
            <p>Relaxations: {active.relaxationsApplied.join(", ") || "none"}</p>
          </div>
        </div>
      )}
    </GlassCard>
  );
}
