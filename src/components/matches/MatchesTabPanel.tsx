"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  FileText,
  HelpCircle,
  Info,
  Mail,
  RefreshCw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
  XCircle,
} from "lucide-react";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";
import { useAuth } from "@/components/auth/AuthProvider";
import { WhyMatchedDrawer } from "@/components/safety/WhyMatchedDrawer";
import { ReportContestModal } from "@/components/safety/ReportContestModal";

type EvidenceItem = {
  id: string;
  chunk_id: string;
  source_type: string;
  source_id: string;
  year?: number | null;
  display_label: string;
  text_snippet: string;
  similarity: number;
};

type ClaimItem = {
  text: string;
  evidence_ids: string[];
  claim_type: string;
  strength: string;
};

type FactItem = { id: string; label: string; text: string };

type MatchItem = {
  id: string;
  problemId: string;
  profileId: string;
  profileType: "researcher" | "expert";
  displayName: string;
  title?: string | null;
  institutionName?: string | null;
  availability: string;
  score: number;
  scoreBreakdown?: {
    weights_version?: string;
    weights?: Record<string, number>;
    components?: Record<string, number>;
    fit_label?: string;
    note?: string;
  } | null;
  rationale?: {
    fit_summary?: string;
    claims?: ClaimItem[];
    gaps?: string[];
    suggested_role?: string;
    insufficient_evidence?: boolean;
    facts?: FactItem[];
    verification?: Array<{
      claim?: string;
      passed: boolean;
      semantic_score?: number;
      entailment_score?: number | null;
      drop_reason?: string | null;
    }>;
  } | null;
  evidence?: EvidenceItem[] | null;
  explanationStatus: "generated" | "low_evidence" | "generation_failed" | "not_generated";
  pipelineVersion?: string | null;
  generatedAt?: string | null;
  rankAtCreation?: number | null;
  status: "suggested" | "accepted" | "rejected" | "expired";
};

const STAGES = [
  "Searching the knowledge index",
  "Ranking candidates",
  "Checking evidence",
  "Writing explanations",
  "Verifying claims",
];

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export function MatchesTabPanel({ problemId }: { problemId: string }) {
  const { user } = useAuth();
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [stageLabel, setStageLabel] = useState<string>("");
  const [progressDone, setProgressDone] = useState(0);
  const [progressTotal, setProgressTotal] = useState(8);
  const [banner, setBanner] = useState<string | null>(null);
  const [runStats, setRunStats] = useState<Record<string, unknown> | null>(null);

  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceItem | null>(null);
  const [openBreakdownId, setOpenBreakdownId] = useState<string | null>(null);
  const [howMadeMatch, setHowMadeMatch] = useState<MatchItem | null>(null);
  const [whyMatchedId, setWhyMatchedId] = useState<string | null>(null);
  const [contestModal, setContestModal] = useState<{ mode: "contest" | "report"; id: string } | null>(null);
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>("wrong domain");
  const [ratedIds, setRatedIds] = useState<Record<string, number>>({});
  const [announcement, setAnnouncement] = useState<string>("");

  const evidenceCloseBtnRef = useRef<HTMLButtonElement | null>(null);

  const loadMatches = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/problems/${problemId}/matches?limit=20`);
      if (res.ok) {
        const json = await res.json();
        setMatches(json.data?.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [problemId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/problems/${problemId}/matches?limit=20`)
      .then((res) => (res.ok ? res.json() : { data: { items: [] } }))
      .then((json) => {
        if (active) setMatches(json.data?.items ?? []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [problemId]);

  useEffect(() => {
    if (!selectedEvidence) return;
    evidenceCloseBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedEvidence(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedEvidence]);

  const handleRunMatching = async (forceRefresh = false) => {
    setRunning(true);
    setBanner(null);
    setStageLabel("Searching the knowledge index");
    setProgressDone(0);

    try {
      const idemKey = `run-${problemId}-${Math.floor(Date.now() / 3000)}`;
      const res = await fetch(`/api/v1/problems/${problemId}/matches/run`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": getCsrfToken(),
          "X-Idempotency-Key": idemKey,
        },
        body: JSON.stringify({ k: 8, force_refresh: forceRefresh }),
      });

      if (res.status === 503) {
        setBanner("Explanations are temporarily unavailable. Showing existing scores and facts only.");
        setRunning(false);
        await loadMatches();
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setBanner(err?.error?.message || "Could not start matching.");
        setRunning(false);
        return;
      }

      const json = await res.json();
      const streamUrl = json.data?.stream_url as string;
      const pollUrl = json.data?.poll_url as string;

      if (typeof EventSource !== "undefined" && streamUrl) {
        const es = new EventSource(streamUrl);
        es.addEventListener("stage", (ev) => {
          const d = JSON.parse((ev as MessageEvent).data);
          setStageLabel(d.stage || "Processing");
        });
        es.addEventListener("explanation_ready", (ev) => {
          const item = JSON.parse((ev as MessageEvent).data);
          setProgressDone((p) => p + 1);
          setAnnouncement(`Match ready for ${item.display_name || "collaborator"}`);
          void loadMatches();
        });
        es.addEventListener("done", (ev) => {
          const d = JSON.parse((ev as MessageEvent).data);
          setRunStats(d.stats ?? null);
          if (d.status === "partial" || d.stats?.llm_unavailable) {
            setBanner("Explanations are temporarily unavailable. Showing scores, breakdown and facts.");
          }
          es.close();
          setRunning(false);
          void loadMatches();
        });
        es.addEventListener("error", () => {
          es.close();
          setRunning(false);
          void loadMatches();
        });
      } else if (pollUrl) {
        // Fallback polling
        for (let i = 0; i < 30; i++) {
          await new Promise((r) => setTimeout(r, 1000));
          const pRes = await fetch(pollUrl);
          if (pRes.ok) {
            const pJson = await pRes.json();
            const st = pJson.data;
            if (st?.progress) {
              setStageLabel(st.progress.stage || "Processing");
              setProgressDone(st.progress.done || 0);
              setProgressTotal(st.progress.total || 8);
            }
            if (st?.status === "done" || st?.status === "partial" || st?.status === "failed") {
              setRunStats(st.stats ?? null);
              break;
            }
          }
        }
        setRunning(false);
        await loadMatches();
      }
    } catch {
      setBanner("Network error while running matching.");
      setRunning(false);
    }
  };

  const handleMatchAction = async (matchId: string, status: "accepted" | "rejected", reason?: string) => {
    const res = await fetch(`/api/v1/matches/${matchId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": getCsrfToken(),
      },
      body: JSON.stringify({ status, ...(reason ? { reason } : {}) }),
    });
    if (res.ok) {
      setMatches((prev) => prev.map((m) => (m.id === matchId ? { ...m, status } : m)));
      setRejectTargetId(null);
    }
  };

  const handleShortlist = async (m: MatchItem) => {
    await fetch("/api/v1/shortlists/items", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": getCsrfToken(),
      },
      body: JSON.stringify({
        problemId,
        profileId: m.profileId,
        profileType: m.profileType,
      }),
    });
    setAnnouncement(`Added ${m.displayName} to shortlist`);
  };

  const handleRateExplanation = async (matchId: string, rating: 1 | 5) => {
    const res = await fetch("/api/v1/feedback-events", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": getCsrfToken(),
      },
      body: JSON.stringify({
        matchId,
        eventType: "explanation_rating",
        rating,
      }),
    });
    if (res.ok) {
      setRatedIds((prev) => ({ ...prev, [matchId]: rating }));
    }
  };

  const stageIdx = Math.max(0, STAGES.indexOf(stageLabel));

  return (
    <GlassCard className="space-y-5">
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-300" aria-hidden="true" />
            Matched Collaborators
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Searches indexed publications, projects, and profiles, reranks top candidates, and verifies every claim against source evidence.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRunMatching(false)}
          disabled={running}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${running ? "animate-spin" : ""}`} aria-hidden="true" />
          {running ? "Matching..." : "Find matches"}
        </button>
      </div>

      {running && (
        <div className="p-4 rounded-xl bg-slate-900/60 border border-indigo-500/30 space-y-2">
          <div className="flex items-center justify-between text-xs text-indigo-200">
            <span>{stageLabel || "Searching the knowledge index"}</span>
            <span>
              {progressDone} / {progressTotal}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-indigo-500 transition-all duration-300"
              style={{ width: `${Math.max(15, Math.min(100, ((stageIdx + 1) / STAGES.length) * 100))}%` }}
            />
          </div>
        </div>
      )}

      {banner && (
        <div role="status" className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{banner}</span>
        </div>
      )}

      {!loading && matches.length === 0 && !running && (
        <div className="p-6 rounded-xl bg-slate-900/40 border border-slate-700/50 text-center space-y-2">
          <p className="text-sm text-slate-200 font-medium">No matches generated yet.</p>
          <p className="text-xs text-slate-400">
            Click &ldquo;Find matches&rdquo; to retrieve and verify collaborators. If results are sparse, try adding more detail to your challenge description or broadening domain filters.
          </p>
        </div>
      )}

      <div className="space-y-4">
        {matches.map((m) => {
          const fit = m.scoreBreakdown?.fit_label || "Partial";
          const qualitativeFit =
            fit === "Strong"
              ? "Strong relevance"
              : fit === "Good"
              ? "Relevant"
              : "Potentially complementary";
          const hasSeedEvidence = (m.evidence ?? []).some(
            (e) =>
              /10\.1016\/j\.nexus\.\d{4}\.\d+/i.test(e.display_label) ||
              /10\.1016\/j\.nexus\.\d{4}\.\d+/i.test(e.text_snippet)
          );
          const evMap = new Map((m.evidence ?? []).map((e) => [e.id, e]));
          const claims = m.rationale?.claims ?? [];
          const gaps = m.rationale?.gaps ?? [];
          const facts = m.rationale?.facts ?? [];

          return (
            <article
              key={m.id}
              tabIndex={0}
              className="p-5 rounded-2xl bg-slate-900/50 border border-slate-700/60 space-y-4 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-white">{m.displayName}</h3>
                    <StatusBadge label={m.profileType} variant="info" />
                    <StatusBadge label={`Availability: ${m.availability}`} variant="neutral" />
                    <StatusBadge
                      label={qualitativeFit}
                      variant={fit === "Strong" ? "success" : fit === "Good" ? "info" : "warning"}
                    />
                    {hasSeedEvidence && (
                      <StatusBadge label="Demonstration / Seed Record" variant="neutral" />
                    )}
                  </div>
                  <p className="text-xs text-slate-300">
                    {[m.title, m.institutionName].filter(Boolean).join(" · ")}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenBreakdownId(openBreakdownId === m.id ? null : m.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-600/60"
                    >
                      Score: {m.score.toFixed(2)}
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    {openBreakdownId === m.id && m.scoreBreakdown?.components && (
                      <div className="absolute right-0 mt-2 w-72 p-4 rounded-xl bg-slate-900 border border-slate-700 shadow-xl z-20 space-y-2.5">
                        <p className="text-xs font-semibold text-white">Score Breakdown</p>
                        {Object.entries(m.scoreBreakdown.components).map(([comp, val]) => {
                          const w = m.scoreBreakdown?.weights?.[comp] ?? 0;
                          return (
                            <div key={comp} className="space-y-1">
                              <div className="flex justify-between text-[11px] text-slate-300">
                                <span>
                                  {comp.replace("_", " ")} (w={w})
                                </span>
                                <span>{Number(val).toFixed(2)}</span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-indigo-400"
                                  style={{ width: `${Math.round(Number(val) * 100)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                        <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-800">
                          Scores are a ranking aid, not a probability.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {m.explanationStatus === "low_evidence" && (
                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700 text-xs text-slate-300 space-y-2">
                  <p className="font-medium text-amber-200">
                    We couldn&apos;t verify enough about this person&apos;s relevant work, so no summary is shown.
                  </p>
                  {facts.length > 0 && (
                    <ul className="list-disc list-inside text-slate-300 space-y-0.5">
                      {facts.map((f) => (
                        <li key={f.id}>{f.text}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {m.explanationStatus === "generation_failed" && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between text-xs text-rose-200">
                  <span>Explanation generation failed for this candidate.</span>
                  <button
                    type="button"
                    onClick={() => void handleRunMatching(true)}
                    className="px-2.5 py-1 rounded bg-rose-600/40 hover:bg-rose-600/60 text-white"
                  >
                    Retry
                  </button>
                </div>
              )}

              {m.explanationStatus === "generated" && m.rationale?.fit_summary && (
                <p className="text-sm text-slate-200 leading-relaxed">{m.rationale.fit_summary}</p>
              )}

              {claims.length > 0 && (
                <ul className="space-y-2">
                  {claims.map((cl, idx) => (
                    <li key={idx} className="text-xs text-slate-200 flex flex-wrap items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>{cl.text}</span>
                      <span className="inline-flex flex-wrap gap-1">
                        {cl.evidence_ids.map((eid) => {
                          const ev = evMap.get(eid);
                          return (
                            <button
                              key={eid}
                              type="button"
                              onClick={() => ev && setSelectedEvidence(ev)}
                              className="px-2 py-0.5 rounded-full bg-indigo-500/20 hover:bg-indigo-500/40 text-indigo-200 text-[11px] border border-indigo-400/30"
                            >
                              {ev ? ev.display_label.split(":")[0] : eid}
                            </button>
                          );
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {gaps.length > 0 && (
                <p className="text-xs text-slate-400 italic">
                  Not shown in available evidence: {gaps.join(" · ")}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  {m.rationale?.suggested_role && m.rationale.suggested_role !== "none" && (
                    <StatusBadge label={`Role: ${m.rationale.suggested_role.replace("_", " ")}`} variant="neutral" />
                  )}
                  <button
                    type="button"
                    onClick={() => setHowMadeMatch(m)}
                    className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200"
                  >
                    <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    How was this match made?
                  </button>
                  <button
                    type="button"
                    onClick={() => setWhyMatchedId(m.id)}
                    className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200"
                  >
                    <Info className="w-3.5 h-3.5" aria-hidden="true" />
                    Why was I matched?
                  </button>
                  <button
                    type="button"
                    onClick={() => setContestModal({ mode: "contest", id: m.id })}
                    className="inline-flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200"
                  >
                    Contest
                  </button>
                </div>

                {m.explanationStatus === "generated" && (
                  <div className="flex items-center gap-1.5 text-xs text-slate-400">
                    <span>Was this explanation accurate?</span>
                    <button
                      type="button"
                      aria-label="Thumbs up explanation"
                      onClick={() => void handleRateExplanation(m.id, 5)}
                      className={`p-1 rounded ${ratedIds[m.id] === 5 ? "text-emerald-400 bg-emerald-500/20" : "hover:text-white"}`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Thumbs down explanation"
                      onClick={() => void handleRateExplanation(m.id, 1)}
                      className={`p-1 rounded ${ratedIds[m.id] === 1 ? "text-rose-400 bg-rose-500/20" : "hover:text-white"}`}
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleMatchAction(m.id, "accepted")}
                  disabled={m.status === "accepted"}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {m.status === "accepted" ? "Accepted" : "Accept"}
                </button>
                <button
                  type="button"
                  onClick={() => setRejectTargetId(rejectTargetId === m.id ? null : m.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
                >
                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  Not a fit
                </button>
                <button
                  type="button"
                  onClick={() => void handleShortlist(m)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add to shortlist
                </button>
                <Link
                  href={`/${m.profileType === "researcher" ? "researchers" : "experts"}/${m.profileId}`}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
                >
                  View profile
                </Link>
                <button
                  type="button"
                  disabled={m.status !== "accepted"}
                  title={m.status !== "accepted" ? "Accept match first to enable contact" : "Contact collaborator"}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600/70 disabled:opacity-40 text-white text-xs"
                >
                  <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                  Contact
                </button>
              </div>

              {rejectTargetId === m.id && (
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <select
                    aria-label="Rejection reason"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
                  >
                    <option value="wrong domain">Wrong domain</option>
                    <option value="not available">Not available</option>
                    <option value="lacks needed skills">Lacks needed skills</option>
                    <option value="other">Other</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleMatchAction(m.id, "rejected", rejectReason)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs"
                  >
                    Confirm Not a fit
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Evidence Side Panel (focus-trapped / Escape closable) */}
      {selectedEvidence && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Source evidence"
          className="fixed inset-y-0 right-0 w-full max-w-md bg-slate-950/95 border-l border-slate-700 p-6 z-50 overflow-y-auto space-y-4 shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-300" aria-hidden="true" />
              {selectedEvidence.display_label}
            </h3>
            <button
              ref={evidenceCloseBtnRef}
              type="button"
              onClick={() => setSelectedEvidence(null)}
              aria-label="Close evidence panel"
              className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-slate-400">
            Evidence ID: {selectedEvidence.id} · Similarity: {selectedEvidence.similarity.toFixed(3)}
          </p>
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
            {selectedEvidence.text_snippet}
          </div>
        </div>
      )}

      {/* How was this match made? Drawer */}
      {howMadeMatch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="How this match was made"
          className="fixed inset-y-0 right-0 w-full max-w-md bg-slate-950/95 border-l border-slate-700 p-6 z-50 overflow-y-auto space-y-4 shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Info className="w-4 h-4 text-indigo-300" aria-hidden="true" />
              How was this match made?
            </h3>
            <button
              type="button"
              onClick={() => setHowMadeMatch(null)}
              aria-label="Close match explanation drawer"
              className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="text-xs text-slate-300 space-y-2">
            <p>Pipeline version: {howMadeMatch.pipelineVersion ?? "v4.0"}</p>
            <p>
              Every match passes 5 stages: (1) Hybrid semantic + keyword retrieval, (2) Cross-encoder reranking, (3) Transparent weighted scoring, (4) Constrained JSON explanation generation, and (5) Claim-level lexical, semantic, and NLI verification.
            </p>
            <p>
              Claims verified: {(howMadeMatch.rationale?.claims ?? []).length}
              {runStats && typeof runStats.dropped_claims === "number"
                ? ` · Dropped in run: ${runStats.dropped_claims}`
                : ""}
            </p>
            {user?.role === "admin" && howMadeMatch.rationale?.verification && (
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <p className="font-semibold text-white">Admin Verification Audit</p>
                {howMadeMatch.rationale.verification.map((v, idx) => (
                  <div key={idx} className="p-2 rounded bg-slate-900 border border-slate-800 text-[11px]">
                    <p className={v.passed ? "text-emerald-300" : "text-rose-300"}>
                      {v.passed ? "PASSED" : `DROPPED (${v.drop_reason})`}
                    </p>
                    <p className="text-slate-300 mt-0.5">{v.claim}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <WhyMatchedDrawer
        matchId={whyMatchedId}
        onClose={() => setWhyMatchedId(null)}
        onContest={(id) => {
          setWhyMatchedId(null);
          setContestModal({ mode: "contest", id });
        }}
      />
      <ReportContestModal
        mode={contestModal?.mode ?? null}
        entityId={contestModal?.id ?? null}
        entityType="match"
        onClose={() => setContestModal(null)}
      />
    </GlassCard>
  );
}
