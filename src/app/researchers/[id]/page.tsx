"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Briefcase,
  Building2,
  Clock,
  Compass,
  Edit3,
  ExternalLink,
  Globe2,
  ShieldCheck,
} from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { useI18n } from "@/components/i18n/I18nProvider";
import { TranslationToggle } from "@/components/i18n/TranslationToggle";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";
import { isSyntheticDoi } from "@/lib/research/profile-foundation";

type ResearcherDetail = {
  id: string;
  title?: string | null;
  department?: string | null;
  bio?: string | null;
  researchAreas: string[];
  secondaryResearchAreas?: string[];
  researchMethods?: string[];
  researchInterests?: string[];
  availability: string;
  weeklyHoursCapacity: number;
  languages: string[];
  orcid?: string | null;
  availabilityConfirmedAt?: string | null;
  affiliationConfirmedAt?: string | null;
  lastExternalSyncAt?: string | null;
  user: { id: string; fullName: string };
  institution?: { name: string; city: string; country: string; website?: string | null } | null;
  skills: Array<{ id: string; name: string; category: string; level: number }>;
  publications: Array<{
    id: string;
    title: string;
    abstract: string;
    year: number;
    venue?: string | null;
    doi?: string | null;
    source?: string | null;
    url?: string | null;
  }>;
  projects: Array<{
    id: string;
    title: string;
    summary: string;
    outcome?: string | null;
    year: number;
    status: string;
    verificationStatus?: string;
  }>;
  completeness?: {
    score: number;
    missingFields: string[];
    availabilityFreshness: string;
    affiliationFreshness: string;
  };
  fieldProvenance?: Array<{
    fieldName: string;
    sourceProvider: string;
    verificationStatus: string;
  }>;
  expertiseClaims?: Array<{
    id: string;
    claimLabel: string;
    claimType: string;
    supportLevel: string;
    evidenceCount: number;
  }>;
  relevantChallenges?: Array<{
    id: string;
    title: string;
    urgency: string;
    status: string;
    geography?: string | null;
    subdomain?: string | null;
    domain?: { slug: string; name: string } | null;
  }>;
  provenanceTier?: "demonstration_seed" | "verified_external" | "user_submitted";
};

export default function ResearcherDetailPage() {
  const { t, locale } = useI18n();
  const { user, showToast } = useAuth();
  const params = useParams<{ id: string }>();
  const { data, loading, error, refetch } = useApiQuery<ResearcherDetail>(`/researchers/${params.id}`);
  const isIndic = locale === "hi" || locale === "pa";
  const indicLocale = locale as "hi" | "pa";

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bioDraft, setBioDraft] = useState("");
  const [areasDraft, setAreasDraft] = useState("");
  const [interestsDraft, setInterestsDraft] = useState("");
  const [availDraft, setAvailDraft] = useState<"open" | "limited" | "closed">("open");

  const startEdit = (r: ResearcherDetail) => {
    setBioDraft(r.bio ?? "");
    setAreasDraft(r.researchAreas.join(", "));
    setInterestsDraft((r.researchInterests ?? []).join(", "));
    setAvailDraft((r.availability as "open" | "limited" | "closed") || "open");
    setEditing(true);
  };

  const saveEdit = async (id: string) => {
    setSaving(true);
    try {
      await apiClient.patch(`/researchers/${id}`, {
        bio: bioDraft.trim() || undefined,
        researchAreas: areasDraft.split(",").map((s) => s.trim()).filter(Boolean),
        researchInterests: interestsDraft.split(",").map((s) => s.trim()).filter(Boolean),
        availability: availDraft,
      });
      showToast("Profile updated and availability confirmed.", "success");
      setEditing(false);
      refetch();
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Could not update profile.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <Link href="/researchers" className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white">
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        {t("detail.backToResearchers")}
      </Link>

      <StateView loading={loading} error={error} data={data} onRetry={refetch} skeletonCount={1}>
        {(r) => {
          const isOwner = Boolean(user && user.id === r.user.id);
          return (
            <div className="space-y-6">
              {/* Identity & Completeness Header */}
              <GlassCard className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-white">{r.user.fullName}</h1>
                    <p className="text-indigo-300 text-sm mt-1">
                      {r.title} {r.department ? `• ${r.department}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      label={t("detail.availability", { value: r.availability })}
                      variant={r.availability === "open" ? "success" : r.availability === "limited" ? "warning" : "neutral"}
                    />
                    {r.provenanceTier === "demonstration_seed" ? (
                      <StatusBadge label="Demonstration / Seed Record" variant="neutral" />
                    ) : r.provenanceTier === "verified_external" ? (
                      <StatusBadge label="Verified External Profile" variant="success" />
                    ) : (
                      <StatusBadge label="User-Submitted Profile" variant="info" />
                    )}
                    {r.completeness && (
                      <StatusBadge
                        label={`Profile completeness: ${r.completeness.score}%`}
                        variant="info"
                      />
                    )}
                    {isOwner && !editing && (
                      <button
                        type="button"
                        onClick={() => startEdit(r)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        Edit Profile
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 text-sm text-slate-300">
                  {r.institution && (
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                      {r.institution.name} ({r.institution.city}, {r.institution.country})
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                    {t("detail.hrsPerWeek", { hours: String(r.weeklyHoursCapacity) })}
                  </span>
                  {r.languages.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Globe2 className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                      {r.languages.join(", ")}
                    </span>
                  )}
                  {r.orcid && (
                    <a
                      href={`https://orcid.org/${r.orcid}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-emerald-300 hover:underline"
                    >
                      ORCID: {r.orcid}
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>

                {/* Freshness & Provenance Summary */}
                <div className="space-y-2">
                  {r.completeness && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <ShieldCheck className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                      <span>Availability freshness: {r.completeness.availabilityFreshness.replace(/_/g, " ")}</span>
                      <span>·</span>
                      <span>Affiliation freshness: {r.completeness.affiliationFreshness.replace(/_/g, " ")}</span>
                      {r.lastExternalSyncAt && (
                        <>
                          <span>·</span>
                          <span>Last external sync: {new Date(r.lastExternalSyncAt).toLocaleDateString()}</span>
                        </>
                      )}
                    </div>
                  )}
                  {r.fieldProvenance && r.fieldProvenance.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                      <span className="font-semibold text-slate-300">Field Provenance:</span>
                      {r.fieldProvenance.map((fp) => (
                        <span
                          key={fp.fieldName}
                          className="px-1.5 py-0.5 rounded bg-slate-800/80 border border-slate-700/60"
                        >
                          {fp.fieldName}: {fp.verificationStatus.replace(/_/g, " ")} ({fp.sourceProvider})
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {editing ? (
                  <div className="p-4 rounded-xl bg-slate-900/70 border border-indigo-500/40 space-y-3 text-xs">
                    <label className="block space-y-1">
                      <span className="text-slate-300 font-medium">Biography</span>
                      <textarea
                        value={bioDraft}
                        onChange={(e) => setBioDraft(e.target.value)}
                        rows={3}
                        className="glass-input w-full p-2.5 rounded-lg text-xs"
                      />
                    </label>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-slate-300 font-medium">Primary Research Areas (comma-separated)</span>
                        <input
                          type="text"
                          value={areasDraft}
                          onChange={(e) => setAreasDraft(e.target.value)}
                          className="glass-input w-full px-3 py-2 rounded-lg text-xs"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-slate-300 font-medium">Collaboration &amp; Research Interests</span>
                        <input
                          type="text"
                          value={interestsDraft}
                          onChange={(e) => setInterestsDraft(e.target.value)}
                          className="glass-input w-full px-3 py-2 rounded-lg text-xs"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="inline-flex items-center gap-2">
                        <span className="text-slate-300">Availability:</span>
                        <select
                          value={availDraft}
                          onChange={(e) => setAvailDraft(e.target.value as "open" | "limited" | "closed")}
                          className="glass-input px-2.5 py-1.5 rounded-lg text-xs"
                        >
                          <option value="open">Open</option>
                          <option value="limited">Limited</option>
                          <option value="closed">Closed</option>
                        </select>
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setEditing(false)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void saveEdit(r.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium"
                        >
                          {saving ? "Saving..." : "Save Changes"}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  r.bio && (
                    <div>
                      <p className="text-slate-200 leading-relaxed">{r.bio}</p>
                      {isIndic && (
                        <TranslationToggle originalText={r.bio} targetLocale={indicLocale} className="mt-2" />
                      )}
                    </div>
                  )
                )}

                {/* Expertise, Skills & Evidence-Linked Claims */}
                <div className="pt-3 border-t border-slate-700/50 space-y-3">
                  {r.researchAreas.length > 0 && (
                    <div>
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Research Areas
                      </h2>
                      <div className="flex flex-wrap gap-2">
                        {r.researchAreas.map((area) => (
                          <StatusBadge key={area} label={area} variant="neutral" />
                        ))}
                      </div>
                    </div>
                  )}

                  {r.expertiseClaims && r.expertiseClaims.length > 0 && (
                    <div>
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Evidence-Linked Expertise Claims
                      </h2>
                      <div className="flex flex-wrap gap-2">
                        {r.expertiseClaims.map((cl) => (
                          <StatusBadge
                            key={cl.id}
                            label={`${cl.claimLabel} · ${cl.supportLevel.replace(/_/g, " ")}`}
                            variant={cl.supportLevel === "independently_verified" || cl.supportLevel === "multi_source_supported" ? "success" : "info"}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {r.researchInterests && r.researchInterests.length > 0 && (
                    <div>
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Collaboration &amp; Research Interests
                      </h2>
                      <div className="flex flex-wrap gap-2">
                        {r.researchInterests.map((ri) => (
                          <StatusBadge key={ri} label={ri} variant="neutral" />
                        ))}
                      </div>
                    </div>
                  )}

                  {r.skills.length > 0 && (
                    <div>
                      <h2 className="text-sm font-semibold text-slate-200 mb-1.5">{t("detail.skillsAndProficiency")}</h2>
                      <div className="flex flex-wrap gap-2">
                        {r.skills.map((s) => (
                          <StatusBadge key={s.id} label={`${s.name} (L${s.level})`} variant="info" />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </GlassCard>

              {/* Publications */}
              <GlassCard className="space-y-4">
                <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-indigo-300" aria-hidden="true" />
                  {t("detail.publications", { count: String(r.publications.length) })}
                </h2>
                <div className="space-y-4">
                  {r.publications.map((pub) => {
                    const seedDoi = isSyntheticDoi(pub.doi);
                    return (
                      <div key={pub.id} className="p-4 rounded-xl bg-slate-900/50 border border-slate-700/40 space-y-1.5">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-semibold text-white text-base">{pub.title}</h3>
                          <span className="text-xs font-mono text-indigo-300 shrink-0">{pub.year}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          {pub.venue && <span>{pub.venue}</span>}
                          {pub.doi && !seedDoi && (
                            <a
                              href={`https://doi.org/${pub.doi}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-indigo-300 hover:underline"
                            >
                              DOI: {pub.doi}
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                          {pub.doi && seedDoi && (
                            <span className="text-amber-400 font-mono text-[11px] px-2 py-0.5 rounded bg-amber-950/40 border border-amber-500/30">
                              Demonstration Seed DOI: {pub.doi} (Non-Crossref)
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-300 leading-relaxed">{pub.abstract}</p>
                        {isIndic && (
                          <TranslationToggle originalText={pub.abstract} targetLocale={indicLocale} variant="compact" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </GlassCard>

              {/* Research Projects */}
              {r.projects.length > 0 && (
                <GlassCard className="space-y-4">
                  <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                    <Briefcase className="w-5 h-5 text-indigo-300" aria-hidden="true" />
                    {t("detail.projects", { count: String(r.projects.length) })}
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {r.projects.map((proj) => (
                      <div key={proj.id} className="p-4 rounded-xl bg-slate-900/50 border border-slate-700/40 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono text-slate-400">{proj.year}</span>
                          <div className="flex items-center gap-1.5">
                            {proj.verificationStatus && (
                              <StatusBadge label={proj.verificationStatus.replace(/_/g, " ")} variant="neutral" />
                            )}
                            <StatusBadge label={proj.status} variant={proj.status === "completed" ? "success" : "info"} />
                          </div>
                        </div>
                        <h3 className="font-semibold text-white">{proj.title}</h3>
                        <p className="text-sm text-slate-300">{proj.summary}</p>
                        {proj.outcome && (
                          <p className="text-xs text-emerald-300">{t("detail.outcome", { value: proj.outcome })}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </GlassCard>
              )}

              {/* Relevant Public Societal Challenges */}
              {r.relevantChallenges && r.relevantChallenges.length > 0 && (
                <GlassCard className="space-y-4">
                  <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                    <Compass className="w-5 h-5 text-indigo-300" aria-hidden="true" />
                    Relevant Societal Challenges
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {r.relevantChallenges.map((c) => (
                      <Link
                        key={c.id}
                        href={`/problems/${c.id}`}
                        className="p-4 rounded-xl bg-slate-900/50 border border-slate-700/50 hover:border-indigo-400/50 transition-colors space-y-2 block"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge label={c.urgency} variant={c.urgency === "critical" ? "danger" : "neutral"} />
                          <StatusBadge label={c.status.replace("_", " ")} variant="info" />
                        </div>
                        <h3 className="text-sm font-semibold text-white">{c.title}</h3>
                        <div className="text-xs text-slate-400">
                          {[c.domain?.name, c.subdomain, c.geography].filter(Boolean).join(" · ")}
                        </div>
                      </Link>
                    ))}
                  </div>
                </GlassCard>
              )}
            </div>
          );
        }}
      </StateView>
    </div>
  );
}
