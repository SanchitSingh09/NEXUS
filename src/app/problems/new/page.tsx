"use client";

import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useApiQuery } from "@/hooks/useApi";
import { useAuth } from "@/components/auth/AuthProvider";
import { GlassCard } from "@/components/ui/GlassPrimitives";

const HowNexusReadsPanel = dynamic(
  () => import("@/components/ai/HowNexusReadsPanel").then((m) => m.HowNexusReadsPanel),
  { ssr: false }
);
const AI_ENABLED = process.env.NEXT_PUBLIC_AI_FEATURES_ENABLED !== "false";

type Domain = { id: string; slug: string; name: string };
type Sdg = { number: number; name: string };

export default function SubmitProblemPage() {
  const router = useRouter();
  const { user, showToast } = useAuth();
  const domains = useApiQuery<Domain[]>("/domains?limit=50");
  const sdgs = useApiQuery<Sdg[]>("/sdgs");

  const [step, setStep] = useState(1);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [domainSlug, setDomainSlug] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [geography, setGeography] = useState("");
  const [urgency, setUrgency] = useState<"low" | "medium" | "high" | "critical">("medium");
  const [stakeholdersRaw, setStakeholdersRaw] = useState("");
  const [selectedSdgs, setSelectedSdgs] = useState<number[]>([]);
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDirty = Boolean(title || description || geography || stakeholdersRaw);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty && !submitting) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty, submitting]);

  const toggleSdg = (num: number) => {
    setSelectedSdgs((prev) =>
      prev.includes(num) ? prev.filter((n) => n !== num) : [...prev, num]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const stakeholders = stakeholdersRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await apiClient.post<{ id: string }>("/problems", {
        title,
        description,
        domainSlug: domainSlug || undefined,
        subdomain: subdomain || undefined,
        geography: geography || undefined,
        urgency,
        stakeholders,
        sdgNumbers: selectedSdgs,
        visibility,
        status: "submitted",
      });

      showToast("Challenge submitted successfully!", "success");
      router.push(`/problems/${res.data.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to submit challenge.");
    } finally {
      setSubmitting(false);
    }
  };

  if (user && !user.emailVerified) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <GlassCard className="text-center space-y-3">
          <h1 className="text-2xl font-bold text-white">Email Verification Required</h1>
          <p className="text-sm text-slate-300">
            Please verify your email address before submitting societal challenges.
          </p>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-white">Submit a Societal Challenge</h1>
        <p className="text-sm text-slate-300 mt-1">Step {step} of 3</p>
      </div>

      <GlassCard>
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div role="alert" className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-sm text-rose-200">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-white">1. Core Challenge Brief</h2>
              <div>
                <label htmlFor="prob-title" className="block text-sm font-medium text-slate-200 mb-1.5">
                  Challenge Title *
                </label>
                <input
                  id="prob-title"
                  type="text"
                  required
                  minLength={5}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Seasonal Fluoride Contamination in Village Handpumps"
                  className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>

              <div>
                <label htmlFor="prob-desc" className="block text-sm font-medium text-slate-200 mb-1.5">
                  Detailed Description * (context, affected population, constraints, desired outcome)
                </label>
                <textarea
                  id="prob-desc"
                  required
                  minLength={20}
                  rows={6}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the field context, who is affected, what has already been tried, and what success looks like..."
                  className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>

              {AI_ENABLED && <HowNexusReadsPanel text={description} />}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={title.trim().length < 5 || description.trim().length < 20}
                  onClick={() => setStep(2)}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-sm font-medium"
                >
                  Next: Context &amp; Domain
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-white">2. Domain, Geography &amp; Urgency</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prob-domain" className="block text-sm font-medium text-slate-200 mb-1.5">
                    Primary Domain
                  </label>
                  <select
                    id="prob-domain"
                    value={domainSlug}
                    onChange={(e) => setDomainSlug(e.target.value)}
                    className="glass-input w-full px-3 py-2.5 rounded-xl text-sm"
                  >
                    <option value="">Select a domain</option>
                    {domains.data?.map((d) => (
                      <option key={d.slug} value={d.slug}>{d.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="prob-urgency" className="block text-sm font-medium text-slate-200 mb-1.5">
                    Urgency
                  </label>
                  <select
                    id="prob-urgency"
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as "low" | "medium" | "high" | "critical")}
                    className="glass-input w-full px-3 py-2.5 rounded-xl text-sm"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prob-geo" className="block text-sm font-medium text-slate-200 mb-1.5">
                    Geography / Location
                  </label>
                  <input
                    id="prob-geo"
                    type="text"
                    value={geography}
                    onChange={(e) => setGeography(e.target.value)}
                    placeholder="e.g., Nalgonda, Telangana, India"
                    className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="prob-subdomain" className="block text-sm font-medium text-slate-200 mb-1.5">
                    Subdomain
                  </label>
                  <input
                    id="prob-subdomain"
                    type="text"
                    value={subdomain}
                    onChange={(e) => setSubdomain(e.target.value)}
                    placeholder="e.g., Drinking Water Quality"
                    className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prob-stakeholders" className="block text-sm font-medium text-slate-200 mb-1.5">
                  Stakeholders (comma-separated)
                </label>
                <input
                  id="prob-stakeholders"
                  type="text"
                  value={stakeholdersRaw}
                  onChange={(e) => setStakeholdersRaw(e.target.value)}
                  placeholder="Village Council, Primary Schools, District Water Board"
                  className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>

              <div className="flex justify-between">
                <button type="button" onClick={() => setStep(1)} className="px-4 py-2 rounded-xl border border-slate-600 text-sm text-slate-200">
                  Back
                </button>
                <button type="button" onClick={() => setStep(3)} className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium">
                  Next: SDGs &amp; Submit
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-white">3. UN SDGs &amp; Visibility</h2>
              <div>
                <span className="block text-sm font-medium text-slate-200 mb-2">Select Relevant SDGs</span>
                <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto p-2 rounded-xl bg-slate-950/40 border border-slate-700/40">
                  {sdgs.data?.map((s) => {
                    const active = selectedSdgs.includes(s.number);
                    return (
                      <button
                        key={s.number}
                        type="button"
                        onClick={() => toggleSdg(s.number)}
                        aria-pressed={active}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                          active
                            ? "bg-indigo-600 text-white border-indigo-400"
                            : "bg-slate-800/70 text-slate-300 border-slate-600/50 hover:bg-slate-700/70"
                        }`}
                      >
                        {s.number}. {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="prob-vis" className="block text-sm font-medium text-slate-200 mb-1.5">
                  Visibility
                </label>
                <select
                  id="prob-vis"
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as "public" | "private")}
                  className="glass-input w-full px-3 py-2.5 rounded-xl text-sm"
                >
                  <option value="public">Public (visible in directory)</option>
                  <option value="private">Private (visible only to you and admins)</option>
                </select>
              </div>

              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(2)} className="px-4 py-2 rounded-xl border border-slate-600 text-sm text-slate-200">
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium"
                >
                  {submitting ? "Submitting..." : "Submit Challenge"}
                </button>
              </div>
            </div>
          )}
        </form>
      </GlassCard>
    </div>
  );
}
