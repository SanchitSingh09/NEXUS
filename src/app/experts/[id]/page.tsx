"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Briefcase, Building2, Clock, Compass, Edit3, Globe2, ShieldCheck } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { useI18n } from "@/components/i18n/I18nProvider";
import { TranslationToggle } from "@/components/i18n/TranslationToggle";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

type ExpertDetail = {
  id: string;
  jobTitle?: string | null;
  yearsExperience?: number | null;
  bio?: string | null;
  industrySector?: string | null;
  specialisations?: string[];
  collaborationInterests?: string[];
  availability: string;
  weeklyHoursCapacity: number;
  engagementTypes: string[];
  languages: string[];
  user: { id: string; fullName: string };
  institution?: { name: string; city: string; country: string } | null;
  skills: Array<{ id: string; name: string; category: string; level: number }>;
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
  expertiseClaims?: Array<{
    id: string;
    claimLabel: string;
    claimType: string;
    supportLevel: string;
  }>;
  fieldProvenance?: Array<{
    fieldName: string;
    sourceProvider: string;
    verificationStatus: string;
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

export default function ExpertDetailPage() {
  const { t, locale } = useI18n();
  const { user, showToast } = useAuth();
  const params = useParams<{ id: string }>();
  const { data, loading, error, refetch } = useApiQuery<ExpertDetail>(`/experts/${params.id}`);
  const isIndic = locale === "hi" || locale === "pa";
  const indicLocale = locale as "hi" | "pa";

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bioDraft, setBioDraft] = useState("");
  const [specDraft, setSpecDraft] = useState("");
  const [interestsDraft, setInterestsDraft] = useState("");
  const [availDraft, setAvailDraft] = useState<"open" | "limited" | "closed">("open");

  const startEdit = (e: ExpertDetail) => {
    setBioDraft(e.bio ?? "");
    setSpecDraft((e.specialisations ?? []).join(", "));
    setInterestsDraft((e.collaborationInterests ?? []).join(", "));
    setAvailDraft((e.availability as "open" | "limited" | "closed") || "open");
    setEditing(true);
  };

  const saveEdit = async (id: string) => {
    setSaving(true);
    try {
      await apiClient.patch(`/experts/${id}`, {
        bio: bioDraft.trim() || undefined,
        specialisations: specDraft.split(",").map((s) => s.trim()).filter(Boolean),
        collaborationInterests: interestsDraft.split(",").map((s) => s.trim()).filter(Boolean),
        availability: availDraft,
      });
      showToast("Expert profile updated and availability confirmed.", "success");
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
      <Link href="/experts" className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white">
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        {t("detail.backToExperts")}
      </Link>

      <StateView loading={loading} error={error} data={data} onRetry={refetch} skeletonCount={1}>
        {(e) => {
          const isOwner = Boolean(user && user.id === e.user.id);
          return (
            <div className="space-y-6">
              <GlassCard className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-white">{e.user.fullName}</h1>
                    <p className="text-indigo-300 text-sm mt-1">
                      {e.jobTitle} {e.industrySector ? `• ${e.industrySector}` : ""}
                      {typeof e.yearsExperience === "number" ? ` • ${e.yearsExperience} yrs experience` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      label={t("detail.availability", { value: e.availability })}
                      variant={e.availability === "open" ? "success" : e.availability === "limited" ? "warning" : "neutral"}
                    />
                    {e.provenanceTier === "demonstration_seed" ? (
                      <StatusBadge label="Demonstration / Seed Record" variant="neutral" />
                    ) : e.provenanceTier === "verified_external" ? (
                      <StatusBadge label="Verified Industry Profile" variant="success" />
                    ) : (
                      <StatusBadge label="User-Submitted Profile" variant="info" />
                    )}
                    {e.completeness && (
                      <StatusBadge label={`Profile completeness: ${e.completeness.score}%`} variant="info" />
                    )}
                    {isOwner && !editing && (
                      <button
                        type="button"
                        onClick={() => startEdit(e)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        Edit Profile
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 text-sm text-slate-300">
                  {e.institution && (
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                      {e.institution.name} ({e.institution.city}, {e.institution.country})
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                    {t("detail.hrsPerWeek", { hours: String(e.weeklyHoursCapacity) })}
                  </span>
                  {e.languages.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Globe2 className="w-4 h-4 text-indigo-300" aria-hidden="true" />
                      {e.languages.join(", ")}
                    </span>
                  )}
                </div>

                {/* Freshness & Provenance Summary */}
                <div className="space-y-2">
                  {e.completeness && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <ShieldCheck className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                      <span>Availability freshness: {e.completeness.availabilityFreshness.replace(/_/g, " ")}</span>
                      <span>·</span>
                      <span>Affiliation freshness: {e.completeness.affiliationFreshness.replace(/_/g, " ")}</span>
                    </div>
                  )}
                  {e.fieldProvenance && e.fieldProvenance.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                      <span className="font-semibold text-slate-300">Field Provenance:</span>
                      {e.fieldProvenance.map((fp) => (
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
                      <span className="text-slate-300 font-medium">Professional Biography</span>
                      <textarea
                        value={bioDraft}
                        onChange={(ev) => setBioDraft(ev.target.value)}
                        rows={3}
                        className="glass-input w-full p-2.5 rounded-lg text-xs"
                      />
                    </label>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-slate-300 font-medium">Industry Specialisations (comma-separated)</span>
                        <input
                          type="text"
                          value={specDraft}
                          onChange={(ev) => setSpecDraft(ev.target.value)}
                          className="glass-input w-full px-3 py-2 rounded-lg text-xs"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-slate-300 font-medium">Collaboration Interests</span>
                        <input
                          type="text"
                          value={interestsDraft}
                          onChange={(ev) => setInterestsDraft(ev.target.value)}
                          className="glass-input w-full px-3 py-2 rounded-lg text-xs"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="inline-flex items-center gap-2">
                        <span className="text-slate-300">Availability:</span>
                        <select
                          value={availDraft}
                          onChange={(ev) => setAvailDraft(ev.target.value as "open" | "limited" | "closed")}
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
                          onClick={() => void saveEdit(e.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium"
                        >
                          {saving ? "Saving..." : "Save Changes"}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  e.bio && (
                    <div>
                      <p className="text-slate-200 leading-relaxed">{e.bio}</p>
                      {isIndic && (
                        <TranslationToggle originalText={e.bio} targetLocale={indicLocale} className="mt-2" />
                      )}
                    </div>
                  )
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-700/50">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-200 mb-2">{t("common.skills")}</h2>
                    <div className="flex flex-wrap gap-2">
                      {e.skills.map((s) => (
                        <StatusBadge key={s.id} label={`${s.name} (L${s.level})`} variant="info" />
                      ))}
                    </div>
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-200 mb-2">{t("detail.engagementTypes")}</h2>
                    <div className="flex flex-wrap gap-2">
                      {e.engagementTypes.map((et) => (
                        <StatusBadge key={et} label={et.replace("_", " ")} variant="success" />
                      ))}
                    </div>
                  </div>
                </div>
              </GlassCard>

              {e.projects.length > 0 && (
                <GlassCard className="space-y-4">
                  <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                    <Briefcase className="w-5 h-5 text-indigo-300" aria-hidden="true" />
                    {t("detail.fieldDeployments", { count: String(e.projects.length) })}
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {e.projects.map((proj) => (
                      <div key={proj.id} className="p-4 rounded-xl bg-slate-900/50 border border-slate-700/40 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono text-slate-400">{proj.year}</span>
                          <StatusBadge label={proj.status} variant={proj.status === "completed" ? "success" : "info"} />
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

              {e.relevantChallenges && e.relevantChallenges.length > 0 && (
                <GlassCard className="space-y-4">
                  <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                    <Compass className="w-5 h-5 text-indigo-300" aria-hidden="true" />
                    Relevant Societal Challenges
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {e.relevantChallenges.map((c) => (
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
