"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  AlertTriangle,
  Sparkles,
  Award,
  Layers,
  MessageSquare,
} from "lucide-react";
import { GlassCard } from "@/components/ui/GlassPrimitives";
import { ComparisonResult } from "@/lib/research/candidate-comparison";

type CandidateComparisonViewProps = {
  data: ComparisonResult;
  onStatusChange?: (shortlistItemId: string, newStatus: string) => void;
  onOpenNotes?: (shortlistItemId: string, candidateName: string) => void;
  onOpenAssessment?: (shortlistItemId: string, candidateName: string) => void;
};

export function CandidateComparisonView({
  data,
  onStatusChange,
  onOpenNotes,
  onOpenAssessment,
}: CandidateComparisonViewProps) {
  const { candidates, insights, problemTitle } = data;
  const [activeTab, setActiveTab] = useState<"matrix" | "insights">("matrix");

  const getFreshnessBadge = (freshness: string) => {
    switch (freshness) {
      case "recently_confirmed":
        return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Recently Confirmed</span>;
      case "externally_updated":
        return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">Externally Synced</span>;
      case "older_information":
        return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">Older Information</span>;
      default:
        return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-400 border border-slate-700">Unknown Freshness</span>;
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 0.8) return "text-emerald-400 border-emerald-500/40 bg-emerald-500/10";
    if (score >= 0.65) return "text-blue-400 border-blue-500/40 bg-blue-500/10";
    return "text-amber-400 border-amber-500/40 bg-amber-500/10";
  };

  return (
    <div className="space-y-6">
      {/* View Switcher Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-md">
        <div>
          <div className="text-xs font-semibold text-violet-400 uppercase tracking-wider">Side-by-Side Candidate Comparison</div>
          <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
            <span>Evaluating {candidates.length} Shortlisted Candidates</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Structured comparative assessment for <strong className="text-slate-200">{problemTitle}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-950 border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab("matrix")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTab === "matrix"
                ? "bg-violet-600 text-white shadow-md shadow-violet-900/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Comparison Matrix
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("insights")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
              activeTab === "insights"
                ? "bg-violet-600 text-white shadow-md shadow-violet-900/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            Comparative Insights
          </button>
        </div>
      </div>

      {activeTab === "insights" ? (
        /* ================= INSIGHTS TAB ================= */
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Section 1: Comparative Strengths */}
          <GlassCard className="p-6 space-y-4 border-slate-800">
            <div className="flex items-center gap-2.5 pb-2 border-b border-slate-800">
              <Award className="w-5 h-5 text-indigo-400" />
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Documented Comparative Strengths</h3>
                <p className="text-xs text-slate-400">Areas where each candidate demonstrates strongest verified evidence</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {insights.strengths.map((s) => (
                <div key={s.candidateId} className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-200 text-xs">{s.candidateName}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/10 text-indigo-300 border border-indigo-500/30">
                      {s.highlight}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{s.details}</p>
                </div>
              ))}
            </div>
          </GlassCard>

          {/* Section 2: Complementary Synergy */}
          <GlassCard className="p-6 space-y-4 border-slate-800">
            <div className="flex items-center gap-2.5 pb-2 border-b border-slate-800">
              <Layers className="w-5 h-5 text-violet-400" />
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Potential Complementarity &amp; Synergy</h3>
                <p className="text-xs text-slate-400">How candidates could complement one another across theoretical and practical facets</p>
              </div>
            </div>

            <div className="space-y-4">
              {insights.complementarity.map((c, idx) => (
                <div key={idx} className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-violet-300">
                    <span>{c.pairNames[0]}</span>
                    <span className="text-slate-500">&amp;</span>
                    <span>{c.pairNames[1]}</span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{c.synergy}</p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-[11px]">
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800/80">
                      <div className="text-slate-400 font-medium mb-1">{c.pairNames[0]} Unique Capabilities:</div>
                      <div className="flex flex-wrap gap-1">
                        {c.distinctCapabilities.first.length > 0 ? (
                          c.distinctCapabilities.first.map((cap) => (
                            <span key={cap} className="px-1.5 py-0.5 rounded bg-violet-950/60 text-violet-300 border border-violet-800/40">
                              {cap}
                            </span>
                          ))
                        ) : (
                          <span className="text-slate-500">None non-overlapping</span>
                        )}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800/80">
                      <div className="text-slate-400 font-medium mb-1">{c.pairNames[1]} Unique Capabilities:</div>
                      <div className="flex flex-wrap gap-1">
                        {c.distinctCapabilities.second.length > 0 ? (
                          c.distinctCapabilities.second.map((cap) => (
                            <span key={cap} className="px-1.5 py-0.5 rounded bg-indigo-950/60 text-indigo-300 border border-indigo-800/40">
                              {cap}
                            </span>
                          ))
                        ) : (
                          <span className="text-slate-500">None non-overlapping</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>

          {/* Section 3: Evaluation Gaps & Missing Evidence */}
          <GlassCard className="p-6 space-y-4 border-slate-800">
            <div className="flex items-center gap-2.5 pb-2 border-b border-slate-800">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Evaluation Gaps &amp; Missing Evidence</h3>
                <p className="text-xs text-slate-400">Factual gaps in available records to verify prior to final commitment</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {insights.evaluationGaps.map((g) => (
                <div key={g.candidateId} className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2 text-xs">
                  <div className="font-semibold text-slate-200">{g.candidateName}</div>
                  <ul className="space-y-1.5 text-slate-300">
                    {g.gaps.map((gap, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-amber-400 mt-0.5">•</span>
                        <span>{gap}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      ) : (
        /* ================= MATRIX TAB ================= */
        <div className="overflow-x-auto pb-4 animate-in fade-in duration-200">
          <div
            className="grid gap-4 min-w-[760px]"
            style={{ gridTemplateColumns: `repeat(${candidates.length}, minmax(260px, 1fr))` }}
          >
            {candidates.map((c) => {
              const scorePct = c.match ? Math.round(c.match.overallScore * 100) : null;

              return (
                <GlassCard key={c.profileId} className="flex flex-col p-5 space-y-5 border-slate-800">
                  {/* Candidate Header */}
                  <div className="space-y-3 pb-4 border-b border-slate-800">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-full bg-violet-600/20 border border-violet-500/30 flex items-center justify-center font-bold text-violet-300 text-sm">
                          {c.displayName.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <Link
                            href={`/${c.profileType === "researcher" ? "researchers" : "experts"}/${c.profileId}`}
                            className="text-sm font-bold text-slate-100 hover:text-violet-300 transition-colors flex items-center gap-1"
                          >
                            <span>{c.displayName}</span>
                            <ExternalLink className="w-3 h-3 text-slate-400" />
                          </Link>
                          <div className="text-[11px] text-slate-400 truncate max-w-[180px]">
                            {c.title || (c.profileType === "researcher" ? "Academic Researcher" : "Industry Expert")}
                          </div>
                        </div>
                      </div>

                      {scorePct !== null && (
                        <div className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${getScoreColor(c.match!.overallScore)}`}>
                          {scorePct}%
                        </div>
                      )}
                    </div>

                    <div className="space-y-1 text-xs">
                      <div className="text-slate-300 font-medium truncate">
                        {c.institutionName || "Affiliation not declared"}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {getFreshnessBadge(c.freshness)}
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-400">
                          {c.provenance.source}
                        </span>
                      </div>
                    </div>

                    {/* Status Dropdown */}
                    {c.shortlistItemId && onStatusChange && (
                      <div className="pt-1">
                        <label className="block text-[10px] font-medium text-slate-400 mb-1">Evaluation Status</label>
                        <select
                          value={c.evaluationStatus || "saved"}
                          onChange={(e) => onStatusChange(c.shortlistItemId!, e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 capitalize focus:outline-none focus:border-violet-500"
                        >
                          <option value="saved">Saved</option>
                          <option value="under_review">Under Review</option>
                          <option value="strong_candidate">Strong Candidate</option>
                          <option value="selected">Selected</option>
                          <option value="not_selected">Not Selected</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Section B: Challenge Match Relevance */}
                  <div className="space-y-2.5 text-xs">
                    <div className="font-semibold text-slate-200 text-xs uppercase tracking-wider flex items-center justify-between">
                      <span>Matching Relevance</span>
                      {c.match?.fitLabel && (
                        <span className="text-[10px] text-violet-400 font-medium">{c.match.fitLabel}</span>
                      )}
                    </div>

                    {c.match?.components ? (
                      <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                        {Object.entries(c.match.components).map(([key, val]) => (
                          <div key={key} className="space-y-0.5">
                            <div className="flex items-center justify-between text-[11px] text-slate-400 capitalize">
                              <span>{key.replace(/_/g, " ")}</span>
                              <span className="font-mono text-slate-300">{Math.round(val * 100)}%</span>
                            </div>
                            <div className="w-full h-1 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-violet-500 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(0, val * 100))}%` }}
                              />
                            </div>
                          </div>
                        ))}

                        {c.match.notEvaluated && c.match.notEvaluated.length > 0 && (
                          <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-800/60">
                            Not evaluated: {c.match.notEvaluated.map((n) => n.replace(/_/g, " ")).join(", ")}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-400 pt-0.5 flex justify-between">
                          <span>Coverage Tier:</span>
                          <span className="font-medium text-slate-200">{c.match.evidenceCoverageTier}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 text-center text-[11px] text-slate-500 bg-slate-950/40 rounded-xl border border-slate-800">
                        No match breakdown computed for this challenge yet.
                      </div>
                    )}
                  </div>

                  {/* Section C: Research Expertise & Skills */}
                  <div className="space-y-2 text-xs">
                    <div className="font-semibold text-slate-200 text-xs uppercase tracking-wider">
                      Expertise &amp; Methods
                    </div>
                    <div className="flex flex-wrap gap-1 max-h-36 overflow-y-auto pr-1">
                      {c.primaryExpertise.map((exp) => (
                        <span
                          key={exp}
                          className="px-2 py-0.5 rounded text-[11px] bg-violet-950/60 text-violet-300 border border-violet-800/40"
                        >
                          {exp}
                        </span>
                      ))}
                      {c.methods.map((m) => (
                        <span
                          key={m}
                          className="px-2 py-0.5 rounded text-[11px] bg-indigo-950/60 text-indigo-300 border border-indigo-800/40"
                        >
                          {m}
                        </span>
                      ))}
                      {c.skills.map((sk) => (
                        <span
                          key={sk}
                          className="px-2 py-0.5 rounded text-[11px] bg-slate-800/80 text-slate-300 border border-slate-700/50"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Section D: Focused Publications */}
                  <div className="space-y-2 text-xs">
                    <div className="font-semibold text-slate-200 text-xs uppercase tracking-wider flex items-center justify-between">
                      <span>Publications</span>
                      <span className="text-[10px] text-slate-400 font-normal">({c.totalPublicationsCount} total)</span>
                    </div>

                    <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                      {c.publications.length === 0 ? (
                        <div className="text-[11px] text-slate-500 italic p-2 bg-slate-950/30 rounded-lg">
                          {c.profileType === "expert" ? "Industry practitioner (no academic papers)" : "No indexed publications"}
                        </div>
                      ) : (
                        c.publications.map((pub) => (
                          <div key={pub.id} className="p-2 rounded-lg bg-slate-950/50 border border-slate-800 space-y-1">
                            <div className="text-[11px] font-medium text-slate-200 line-clamp-2 leading-snug">
                              {pub.title}
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-slate-400">
                              <span>{pub.year} {pub.venue ? `· ${pub.venue}` : ""}</span>
                              {pub.doi && (
                                <a
                                  href={`https://doi.org/${pub.doi}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-violet-400 hover:text-violet-300 flex items-center gap-0.5"
                                >
                                  DOI <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              )}
                            </div>
                            {pub.isSeedDoi && (
                              <span className="inline-block px-1 py-0.2 rounded text-[9px] bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                Demo Seed DOI
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Section E: Projects & Practical Experience */}
                  <div className="space-y-2 text-xs">
                    <div className="font-semibold text-slate-200 text-xs uppercase tracking-wider flex items-center justify-between">
                      <span>Projects &amp; Experience</span>
                      <span className="text-[10px] text-slate-400 font-normal">({c.totalProjectsCount} total)</span>
                    </div>

                    <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                      {c.projects.length === 0 ? (
                        <div className="text-[11px] text-slate-500 italic p-2 bg-slate-950/30 rounded-lg">
                          No practical project records in indexed data
                        </div>
                      ) : (
                        c.projects.map((proj) => (
                          <div key={proj.id} className="p-2 rounded-lg bg-slate-950/50 border border-slate-800 space-y-1">
                            <div className="text-[11px] font-medium text-slate-200 line-clamp-1">{proj.title}</div>
                            <div className="text-[10px] text-slate-400 line-clamp-2">{proj.summary}</div>
                            <div className="text-[9px] text-slate-500">{proj.year} · {proj.verificationStatus}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Section F: Collaboration Suitability */}
                  <div className="space-y-2 text-xs">
                    <div className="font-semibold text-slate-200 text-xs uppercase tracking-wider">
                      Collaboration Capacity
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1.5 text-xs text-slate-300">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Availability:</span>
                        <span className="font-medium capitalize text-slate-200">{c.availability}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Capacity:</span>
                        <span className="font-medium text-slate-200">{c.weeklyHoursCapacity} hrs/week</span>
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Confirmation:</span>
                        <span>{getFreshnessBadge(c.availabilityFreshness)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Section G: Actions & Notes */}
                  <div className="pt-2 mt-auto border-t border-slate-800/80 flex flex-col gap-2">
                    {c.shortlistItemId && (
                      <div className="flex items-center gap-2">
                        {onOpenNotes && (
                          <button
                            type="button"
                            onClick={() => onOpenNotes(c.shortlistItemId!, c.displayName)}
                            className="flex-1 py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-violet-400" />
                            <span>Notes ({c.notesCount})</span>
                          </button>
                        )}
                        {onOpenAssessment && (
                          <button
                            type="button"
                            onClick={() => onOpenAssessment(c.shortlistItemId!, c.displayName)}
                            className="flex-1 py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Award className="w-3.5 h-3.5 text-indigo-400" />
                            <span>Assess</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </GlassCard>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
