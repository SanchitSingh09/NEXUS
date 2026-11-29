"use client";

import React, { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Sparkles, RotateCcw, X, AlertTriangle } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useApiQuery } from "@/hooks/useApi";
import { useAuth } from "@/components/auth/AuthProvider";
import { EmailVerificationGate } from "@/components/auth/EmailVerificationGate";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";
import {
  MultimodalInputFoundation,
  type SubmissionAssetSummary,
} from "@/components/submissions/MultimodalInputFoundation";
import { MultilingualChallengeBar } from "@/components/submissions/MultilingualChallengeBar";
import { GuidedChallengeAssistant } from "@/components/submissions/GuidedChallengeAssistant";
import { RelatedChallengesPanel } from "@/components/submissions/RelatedChallengesPanel";
import {
  VersionHistoryDrawer,
  type DraftRevisionItem,
} from "@/components/submissions/VersionHistoryDrawer";
import {
  clearOfflineDraftSnapshot,
  saveOfflineDraftSnapshot,
} from "@/lib/submissions/offlineDraftStore";
import type { InputMethod } from "@/lib/submissions/types";
import type { TextDirection } from "@/lib/i18n/languages";

const HowNexusReadsPanel = dynamic(
  () => import("@/components/ai/HowNexusReadsPanel").then((m) => m.HowNexusReadsPanel),
  { ssr: false }
);
const AI_ENABLED = process.env.NEXT_PUBLIC_AI_FEATURES_ENABLED !== "false";

type Domain = { id: string; slug: string; name: string };
type Sdg = { number: number; name: string };

type StructureOutput = {
  title_suggestion: string;
  domain: string;
  secondary_domains: string[];
  subdomain: string;
  sdg_tags: number[];
  required_skills: string[];
  stakeholders: string[];
  affected_population: string | null;
  geography: string | null;
  urgency: "low" | "medium" | "high" | "critical";
  urgency_reason: string;
  desired_outcome: string | null;
  needs_clarification: boolean;
  clarification_questions: string[];
  is_in_scope: boolean;
  out_of_scope_reason: string | null;
  confidence: number;
};

type StructureMeta = {
  schema_version?: string;
  taxonomy_version?: string;
  analysis_id?: string;
  variant: string;
  prompt_version: string;
  model: string;
  repaired: boolean;
  latency_ms: number;
  flags: string[];
  error_code?: string | null;
  skill_matches: Array<{ raw: string; canonical?: string; similarity: number; band: string }>;
  domain_disagreement: boolean;
  alternative_domain?: string | null;
  research_areas?: string[];
  keywords?: string[];
  provisional_domain?: string | null;
  missing_information?: string[];
  warnings?: string[];
};

type FieldKey =
  | "title"
  | "domain"
  | "subdomain"
  | "geography"
  | "urgency"
  | "stakeholders"
  | "sdgs"
  | "skills"
  | "desiredOutcome";

type FieldProvenance = "empty" | "ai" | "user";

const INITIAL_PROVENANCE: Record<FieldKey, FieldProvenance> = {
  title: "empty",
  domain: "empty",
  subdomain: "empty",
  geography: "empty",
  urgency: "empty",
  stakeholders: "empty",
  sdgs: "empty",
  skills: "empty",
  desiredOutcome: "empty",
};

const ANALYSIS_STAGES = [
  "Reading your text",
  "Identifying the domain",
  "Finding the skills needed",
];

export default function SubmitProblemPage() {
  const router = useRouter();
  const { user, loading: authLoading, showToast } = useAuth();
  const domains = useApiQuery<Domain[]>("/domains?limit=50");
  const sdgs = useApiQuery<Sdg[]>("/sdgs");

  const [step, setStep] = useState(1);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [descriptionDir, setDescriptionDir] = useState<TextDirection>("ltr");
  const [domainSlug, setDomainSlug] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [geography, setGeography] = useState("");
  const [urgency, setUrgency] = useState<"low" | "medium" | "high" | "critical">("medium");
  const [stakeholdersRaw, setStakeholdersRaw] = useState("");
  const [selectedSdgs, setSelectedSdgs] = useState<number[]>([]);
  const [requiredSkills, setRequiredSkills] = useState<string[]>([]);
  const [newSkill, setNewSkill] = useState("");
  const [desiredOutcome, setDesiredOutcome] = useState("");
  const [visibility, setVisibility] = useState<
    "public" | "private" | "organisation_only" | "restricted_collaboration"
  >("private");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [draftVersion, setDraftVersion] = useState<number>(1);
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "unsaved" | "saving" | "saved" | "error" | "offline" | "reconnecting"
  >("idle");
  const [revisions, setRevisions] = useState<DraftRevisionItem[]>([]);
  const [recoveryCandidate, setRecoveryCandidate] = useState<{
    id: string;
    title: string;
    updatedAt: string;
  } | null>(null);
  const [conflictInfo, setConflictInfo] = useState<{
    serverVersion: number;
    serverTitle: string;
    serverDescription: string;
  } | null>(null);
  const isHydratingDraftRef = useRef(false);
  const saveSeqRef = useRef(0);
  const idempotencyKeyRef = useRef<string>("");
  const [inputMethod, setInputMethod] = useState<InputMethod>("text");
  const [assets, setAssets] = useState<SubmissionAssetSummary[]>([]);

  // AI "Analyse my problem" state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStageIdx, setAiStageIdx] = useState(0);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{ structure: StructureOutput; meta: StructureMeta } | null>(null);
  const [analyzedText, setAnalyzedText] = useState<string>("");
  const [fieldProvenance, setFieldProvenance] = useState<Record<FieldKey, FieldProvenance>>(INITIAL_PROVENANCE);
  const [clarificationAnswers, setClarificationAnswers] = useState<Record<number, string>>({});
  const [showHowDecided, setShowHowDecided] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const latestRequestSeqRef = useRef(0);

  const wordCount = description.trim() ? description.trim().split(/\s+/).length : 0;
  const canAnalyze = wordCount >= 40;
  const isAnalysisStale = Boolean(aiResult && analyzedText && description.trim() !== analyzedText && !aiLoading);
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

  useEffect(() => {
    if (!aiLoading) return;
    const t1 = setTimeout(() => setAiStageIdx(1), 800);
    const t2 = setTimeout(() => setAiStageIdx(2), 1800);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [aiLoading]);

  const runAnalysis = async (textToAnalyze: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqSeq = ++latestRequestSeqRef.current;

    setAiLoading(true);
    setAiStageIdx(0);
    setAiError(null);

    try {
      const res = await apiClient.post<{ structure: StructureOutput; meta: StructureMeta }>(
        "/ai/problems/structure",
        { text: textToAnalyze, variant: "auto" },
        { signal: controller.signal }
      );
      if (controller.signal.aborted || reqSeq !== latestRequestSeqRef.current) return;

      const { structure } = res.data;
      setAiResult(res.data);
      setAnalyzedText(textToAnalyze.trim());

      // Atomically replace all AI-owned or empty fields; preserve only fields manually edited by the user
      if (fieldProvenance.title !== "user") setTitle(structure.title_suggestion);
      if (fieldProvenance.domain !== "user") setDomainSlug(structure.domain);
      if (fieldProvenance.subdomain !== "user") setSubdomain(structure.subdomain);
      if (fieldProvenance.geography !== "user") setGeography(structure.geography || "");
      if (fieldProvenance.urgency !== "user") setUrgency(structure.urgency);
      if (fieldProvenance.stakeholders !== "user") setStakeholdersRaw(structure.stakeholders.join(", "));
      if (fieldProvenance.sdgs !== "user") setSelectedSdgs(structure.sdg_tags);
      if (fieldProvenance.skills !== "user") setRequiredSkills(structure.required_skills);
      if (fieldProvenance.desiredOutcome !== "user") setDesiredOutcome(structure.desired_outcome || "");

      setFieldProvenance((prev) => ({
        title: prev.title === "user" ? "user" : "ai",
        domain: prev.domain === "user" ? "user" : "ai",
        subdomain: prev.subdomain === "user" ? "user" : "ai",
        geography: prev.geography === "user" ? "user" : structure.geography ? "ai" : "empty",
        urgency: prev.urgency === "user" ? "user" : "ai",
        stakeholders: prev.stakeholders === "user" ? "user" : structure.stakeholders.length > 0 ? "ai" : "empty",
        sdgs: prev.sdgs === "user" ? "user" : structure.sdg_tags.length > 0 ? "ai" : "empty",
        skills: prev.skills === "user" ? "user" : structure.required_skills.length > 0 ? "ai" : "empty",
        desiredOutcome: prev.desiredOutcome === "user" ? "user" : structure.desired_outcome ? "ai" : "empty",
      }));
      showToast("Semantic analysis complete — review and edit extracted fields.", "success");
    } catch (err) {
      if (controller.signal.aborted || reqSeq !== latestRequestSeqRef.current) return;
      setAiError(
        err instanceof ApiClientError
          ? err.message
          : "AI analysis is temporarily unavailable. Your original submission has been preserved."
      );
    } finally {
      if (reqSeq === latestRequestSeqRef.current) {
        setAiLoading(false);
      }
    }
  };

  const handleReanalyseWithClarifications = () => {
    const qaLines = (aiResult?.structure.clarification_questions || [])
      .map((q, idx) => {
        const ans = clarificationAnswers[idx]?.trim();
        return ans ? `Q: ${q}\nA: ${ans}` : "";
      })
      .filter(Boolean)
      .join("\n");
    const updatedText = qaLines ? `${description}\n\nAdditional details:\n${qaLines}` : description;
    runAnalysis(updatedText);
  };

  const clearMarker = (field: FieldKey) => {
    setFieldProvenance((prev) => ({ ...prev, [field]: "user" }));
  };

  const resetField = (field: FieldKey) => {
    if (!aiResult) return;
    const s = aiResult.structure;
    if (field === "title") setTitle(s.title_suggestion);
    if (field === "domain") setDomainSlug(s.domain);
    if (field === "subdomain") setSubdomain(s.subdomain);
    if (field === "geography") setGeography(s.geography || "");
    if (field === "urgency") setUrgency(s.urgency);
    if (field === "stakeholders") setStakeholdersRaw(s.stakeholders.join(", "));
    if (field === "sdgs") setSelectedSdgs(s.sdg_tags);
    if (field === "skills") setRequiredSkills(s.required_skills);
    if (field === "desiredOutcome") setDesiredOutcome(s.desired_outcome || "");
    setFieldProvenance((prev) => ({ ...prev, [field]: "ai" }));
  };

  const renderMarker = (field: FieldKey) => {
    if (!aiResult) return null;
    const prov = fieldProvenance[field];
    if (prov === "ai") {
      return (
        <span className="ml-2 text-[11px] px-1.5 py-0.5 rounded bg-indigo-950 text-indigo-200 border border-indigo-500/40">
          AI suggested
        </span>
      );
    }
    if (prov === "user") {
      return (
        <span className="ml-2 inline-flex items-center gap-1.5">
          <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-200 border border-emerald-500/40">
            User edited
          </span>
          <button
            type="button"
            onClick={() => resetField(field)}
            className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Reset to suggestion
          </button>
        </span>
      );
    }
    return null;
  };

  const toggleSdg = (num: number) => {
    clearMarker("sdgs");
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

      const structuredPayload = aiResult
        ? {
            ai_suggestion: aiResult.structure,
            meta: {
              variant: aiResult.meta.variant,
              prompt_version: aiResult.meta.prompt_version,
              model: aiResult.meta.model,
            },
            suggestion_accepted: {
              title: title === aiResult.structure.title_suggestion,
              domain: domainSlug === aiResult.structure.domain,
              subdomain: subdomain === aiResult.structure.subdomain,
              geography: geography === (aiResult.structure.geography || ""),
              urgency: urgency === aiResult.structure.urgency,
              stakeholders: stakeholdersRaw === aiResult.structure.stakeholders.join(", "),
              sdgs: JSON.stringify(selectedSdgs) === JSON.stringify(aiResult.structure.sdg_tags),
              skills: JSON.stringify(requiredSkills) === JSON.stringify(aiResult.structure.required_skills),
            },
            final_values: {
              required_skills: requiredSkills,
              desired_outcome: desiredOutcome || null,
            },
          }
        : undefined;

      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current =
          typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `sub-${Date.now()}`;
      }
      const finalized = submissionId
        ? await apiClient.post<{ id: string }>(`/submissions/${submissionId}/finalize`, {
            idempotencyKey: idempotencyKeyRef.current,
            title,
            description,
            domainId: domains.data?.find((d) => d.slug === domainSlug)?.id ?? null,
            subdomain: subdomain || null,
            geography: geography || null,
            urgency,
            stakeholders,
            sdgTags: selectedSdgs,
            visibility,
            structured: structuredPayload ?? null,
            userConfirmedText: description,
          })
        : await apiClient.post<{ id: string }>("/problems", {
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
            structured: structuredPayload,
          });

      if (submissionId) {
        await clearOfflineDraftSnapshot(submissionId);
      }
      showToast("Challenge submitted successfully!", "success");
      router.push(`/problems/${finalized.data.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to submit challenge.");
    } finally {
      setSubmitting(false);
    }
  };

  const loadDraftById = async (draftId: string) => {
    isHydratingDraftRef.current = true;
    try {
      const res = await apiClient.get<{
        id: string;
        title: string;
        description: string;
        inputMethod: InputMethod;
        draftVersion: number;
        workflowStage: string;
        draftState?: Record<string, unknown> | null;
        submissionAssets?: SubmissionAssetSummary[];
        draftRevisions?: DraftRevisionItem[];
      }>(`/submissions/${draftId}`);
      const d = res.data;
      setSubmissionId(d.id);
      setDraftVersion(d.draftVersion || 1);
      setTitle(d.title === "Untitled Challenge Draft" ? "" : d.title);
      setDescription(d.description === "Draft societal challenge submission." ? "" : d.description);
      setInputMethod(d.inputMethod || "text");
      setAssets(d.submissionAssets || []);
      setRevisions(d.draftRevisions || []);
      const st = d.draftState || {};
      if (typeof st.domainSlug === "string") setDomainSlug(st.domainSlug);
      if (typeof st.subdomain === "string") setSubdomain(st.subdomain);
      if (typeof st.geography === "string") setGeography(st.geography);
      if (typeof st.urgency === "string") setUrgency(st.urgency as "low" | "medium" | "high" | "critical");
      if (typeof st.stakeholdersRaw === "string") setStakeholdersRaw(st.stakeholdersRaw);
      if (Array.isArray(st.selectedSdgs)) setSelectedSdgs(st.selectedSdgs as number[]);
      if (Array.isArray(st.requiredSkills)) setRequiredSkills(st.requiredSkills as string[]);
      if (typeof st.desiredOutcome === "string") setDesiredOutcome(st.desiredOutcome);
      if (typeof st.step === "number" && st.step >= 1 && st.step <= 3) setStep(st.step);
      setRecoveryCandidate(null);
      setSaveStatus("saved");
    } catch {
      showToast("Could not load requested draft.", "error");
    } finally {
      setTimeout(() => {
        isHydratingDraftRef.current = false;
      }, 150);
    }
  };

  const persistDraftNow = async (forceOverwrite = false): Promise<boolean> => {
    const seq = ++saveSeqRef.current;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSaveStatus("offline");
      if (submissionId) {
        await saveOfflineDraftSnapshot({
          draftId: submissionId,
          draftVersion,
          title: title || "Untitled Challenge Draft",
          description: description || "Draft societal challenge submission.",
          workflowStage: `step_${step}`,
          draftState: {
            domainSlug,
            subdomain,
            geography,
            urgency,
            stakeholdersRaw,
            selectedSdgs,
            requiredSkills,
            desiredOutcome,
            step,
          },
          savedAt: new Date().toISOString(),
        });
      }
      return false;
    }

    setSaveStatus("saving");
    const workingState = {
      domainSlug,
      subdomain,
      geography,
      urgency,
      stakeholdersRaw,
      selectedSdgs,
      requiredSkills,
      desiredOutcome,
      step,
    };

    try {
      if (!submissionId) {
        const created = await apiClient.post<{ id: string; draftVersion: number }>("/submissions", {
          inputMethod,
          title: title.trim() || "Untitled Challenge Draft",
          description: description.trim() || "Draft societal challenge submission.",
          originalText: description.trim() || undefined,
          workflowStage: `step_${step}`,
          draftState: workingState,
          visibility: "private",
        });
        if (seq !== saveSeqRef.current) return true;
        setSubmissionId(created.data.id);
        setDraftVersion(created.data.draftVersion || 1);
        setSaveStatus("saved");
        return true;
      }

      const updated = await apiClient.patch<{ draftVersion: number }>(`/submissions/${submissionId}`, {
        inputMethod,
        title: title.trim() || "Untitled Challenge Draft",
        description: description.trim() || "Draft societal challenge submission.",
        workflowStage: `step_${step}`,
        draftState: workingState,
        expectedVersion: draftVersion,
        forceOverwrite,
      });
      if (seq !== saveSeqRef.current) return true;
      setDraftVersion(updated.data.draftVersion);
      setConflictInfo(null);
      setSaveStatus("saved");
      await clearOfflineDraftSnapshot(submissionId);
      return true;
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "VERSION_CONFLICT") {
        const d = (err.details || {}) as {
          serverVersion?: number;
          serverTitle?: string;
          serverDescription?: string;
        };
        setConflictInfo({
          serverVersion: d.serverVersion || draftVersion + 1,
          serverTitle: d.serverTitle || "",
          serverDescription: d.serverDescription || "",
        });
        setSaveStatus("error");
        return false;
      }
      setSaveStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
      return false;
    }
  };

  // Load ?draftId= or check for unfinished draft on mount
  useEffect(() => {
    if (!user?.emailVerified) return;
    const params = new URLSearchParams(window.location.search);
    const qDraftId = params.get("draftId");
    if (qDraftId) {
      const t = setTimeout(() => {
        void loadDraftById(qDraftId);
      }, 0);
      return () => clearTimeout(t);
    }
    void apiClient
      .get<Array<{ id: string; title: string; updatedAt: string }>>("/submissions?status=draft&filter=all&sort=updated")
      .then((res) => {
        const first = res.data?.[0];
        if (first) {
          setRecoveryCandidate(first);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.emailVerified]);

  // 1.5s Debounced Autosave (zero Gemini calls)
  useEffect(() => {
    if (!user?.emailVerified || !isDirty || isHydratingDraftRef.current) return;
    const markTimer = setTimeout(() => {
      setSaveStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "unsaved");
    }, 0);
    const timer = setTimeout(() => {
      void persistDraftNow(false);
    }, 1500);
    return () => {
      clearTimeout(markTimer);
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    user?.emailVerified,
    isDirty,
    title,
    description,
    domainSlug,
    subdomain,
    geography,
    urgency,
    stakeholdersRaw,
    selectedSdgs,
    requiredSkills,
    desiredOutcome,
    step,
    inputMethod,
  ]);

  // Reconnect listener
  useEffect(() => {
    const onOnline = () => {
      if (saveStatus === "offline" && isDirty) {
        setSaveStatus("reconnecting");
        void persistDraftNow(false);
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveStatus, isDirty]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/auth/login?callbackUrl=%2Fproblems%2Fnew");
    }
  }, [authLoading, user, router]);

  if (authLoading) {
    return (
      <div className="max-w-3xl space-y-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 animate-pulse h-48" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto py-12 text-center text-sm text-slate-300">
        Redirecting to Sign In…
      </div>
    );
  }

  if (!user.emailVerified) {
    return <EmailVerificationGate email={user.email} returnTo="/problems/new" />;
  }

  return (
    <div className="max-w-3xl pt-4 sm:pt-6 pb-12 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-white">Submit a Societal Challenge</h1>
          <p className="text-sm text-slate-300 mt-1">
            Step {step} of 3
            {saveStatus !== "idle" && (
              <span className="ml-3 text-xs font-medium text-slate-400">
                {saveStatus === "saving" && "· Saving..."}
                {saveStatus === "saved" && "· Saved"}
                {saveStatus === "unsaved" && "· Unsaved changes"}
                {saveStatus === "offline" && "· Offline (buffered locally)"}
                {saveStatus === "reconnecting" && "· Reconnecting..."}
                {saveStatus === "error" && "· Save failed"}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <VersionHistoryDrawer
            submissionId={submissionId}
            revisions={revisions}
            onRestored={(restored) => {
              isHydratingDraftRef.current = true;
              setTitle(restored.title);
              setDescription(restored.description);
              setDraftVersion(restored.draftVersion);
              setSaveStatus("saved");
              setTimeout(() => {
                isHydratingDraftRef.current = false;
              }, 150);
              showToast("Previous draft version restored.", "success");
            }}
          />
          <button
            type="button"
            onClick={async () => {
              if (isDirty) {
                const ok = await persistDraftNow(false);
                if (!ok && saveStatus !== "offline") {
                  showToast("Could not confirm server save; please retry or check conflict.", "error");
                  return;
                }
              }
              router.push("/drafts");
            }}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700"
          >
            Save &amp; Exit
          </button>
        </div>
      </div>

      {recoveryCandidate && !submissionId && (
        <div className="p-3.5 rounded-xl bg-indigo-950/60 border border-indigo-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-slate-200">
            <span className="font-semibold text-white">
              You have an unfinished challenge submission. Would you like to continue where you left off?
            </span>{" "}
            <span className="text-slate-400">
              (&ldquo;{recoveryCandidate.title}&rdquo; · {new Date(recoveryCandidate.updatedAt).toLocaleString()})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDraftById(recoveryCandidate.id)}
              className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold"
            >
              Continue Draft
            </button>
            <button
              type="button"
              onClick={() => router.push("/drafts")}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              View Drafts
            </button>
            <button
              type="button"
              onClick={async () => {
                await apiClient.delete(`/submissions/${recoveryCandidate.id}`).catch(() => {});
                setRecoveryCandidate(null);
              }}
              className="px-2.5 py-1.5 rounded-lg text-rose-300 hover:bg-rose-950/60"
            >
              Discard Draft
            </button>
          </div>
        </div>
      )}

      {conflictInfo && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-amber-950/60 border border-amber-500/50 text-xs text-amber-100 space-y-2"
        >
          <div className="font-semibold text-amber-300">
            Concurrent Edit Conflict Detected (Server v{conflictInfo.serverVersion} vs Local v{draftVersion})
          </div>
          <p className="text-amber-200/90">
            This draft was updated in another tab or device. Choose whether to reload the latest server version or keep
            your local edits.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => submissionId && void loadDraftById(submissionId)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white"
            >
              Reload Server Version
            </button>
            <button
              type="button"
              onClick={() => void persistDraftNow(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold"
            >
              Keep My Changes (Overwrite)
            </button>
          </div>
        </div>
      )}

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

              <MultimodalInputFoundation
                submissionId={submissionId}
                inputMethod={inputMethod}
                onInputMethodChange={setInputMethod}
                assets={assets}
                onAssetsChange={setAssets}
                ensureDraftSubmission={async (method) => {
                  if (submissionId) return submissionId;
                  const res = await apiClient.post<{ id: string }>("/submissions", {
                    inputMethod: method,
                    title: title.trim() || "Untitled Challenge Draft",
                    description: description.trim() || "Draft societal challenge submission.",
                    originalText: description.trim() || undefined,
                    visibility: "private",
                  });
                  setSubmissionId(res.data.id);
                  return res.data.id;
                }}
                onConfirmTranscription={(confirmedText, andAnalyse) => {
                  setDescription(confirmedText);
                  if (andAnalyse) {
                    void runAnalysis(confirmedText);
                  }
                }}
              />

              <div>
                <label htmlFor="prob-desc" className="block text-sm font-medium text-slate-200 mb-1.5">
                  Detailed Description * ({wordCount} words — write 40+ words to unlock AI analysis)
                </label>
                <textarea
                  id="prob-desc"
                  dir={descriptionDir}
                  required
                  minLength={20}
                  rows={6}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the field context, who is affected, what has already been tried, and what success looks like..."
                  className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>

              <MultilingualChallengeBar
                description={description}
                submissionId={submissionId}
                onDirectionChange={setDescriptionDir}
              />

              {AI_ENABLED && (
                <GuidedChallengeAssistant
                  description={description}
                  submissionId={submissionId}
                  onApplyDescription={(nextText, andAnalyze) => {
                    setDescription(nextText);
                    if (andAnalyze) {
                      void runAnalysis(nextText);
                    }
                  }}
                />
              )}

              {AI_ENABLED && (
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-900/60 border border-indigo-500/30">
                  <div className="text-xs text-slate-300">
                    {aiLoading ? (
                      <span className="text-indigo-300 font-medium">
                        {ANALYSIS_STAGES[aiStageIdx]}...
                      </span>
                    ) : (
                      "Let NEXUS extract title, domain, SDGs, skills, and urgency for you to review."
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {aiLoading ? (
                      <button
                        type="button"
                        onClick={() => {
                          abortRef.current?.abort();
                          setAiLoading(false);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-rose-500/50 text-xs text-rose-200 hover:bg-rose-950/60"
                      >
                        Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canAnalyze}
                        title={canAnalyze ? "Analyse my problem" : "Enter at least 40 words to enable AI analysis"}
                        onClick={() => runAnalysis(description)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-medium transition-colors"
                      >
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        Analyse my problem
                      </button>
                    )}
                  </div>
                </div>
              )}

              {aiError && (
                <div role="alert" className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-xs text-amber-200 flex items-center justify-between gap-3">
                  <span>{aiError}</span>
                  <button
                    type="button"
                    onClick={() => runAnalysis(description)}
                    className="px-2.5 py-1 rounded bg-amber-800/70 text-white shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {aiResult && (
                <div className="p-4 rounded-xl bg-slate-900/75 border border-indigo-400/40 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        label={
                          isAnalysisStale
                            ? "Description Changed — Re-analysis Recommended"
                            : aiResult.structure.needs_clarification
                            ? "Partial Result — More Context Recommended"
                            : "Semantic Analysis Complete — Review & Edit"
                        }
                        variant={isAnalysisStale || aiResult.structure.needs_clarification ? "warning" : "success"}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowHowDecided((v) => !v)}
                      className="text-xs text-indigo-300 hover:underline"
                    >
                      {showHowDecided ? "Hide model details" : "Model & skill details"}
                    </button>
                  </div>

                  {isAnalysisStale && (
                    <div role="status" className="p-3 rounded-lg bg-amber-950/60 border border-amber-500/40 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
                      <span>Your challenge description has changed since the last analysis.</span>
                      <button
                        type="button"
                        disabled={!canAnalyze}
                        onClick={() => runAnalysis(description)}
                        className="px-3 py-1 rounded-md bg-amber-700 hover:bg-amber-600 disabled:opacity-40 text-white font-medium"
                      >
                        Re-analyse now
                      </button>
                    </div>
                  )}

                  {aiResult.meta.provisional_domain && (
                    <div className="p-2.5 rounded-lg bg-indigo-950/60 border border-indigo-500/30 text-xs text-indigo-200">
                      Emerging / Interdisciplinary classification detected: <strong>{aiResult.meta.provisional_domain}</strong>
                    </div>
                  )}

                  {/* Immediately visible & editable extracted analysis fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label htmlFor="ai-domain" className="block text-xs font-medium text-slate-300 mb-1">
                        Primary Domain {renderMarker("domain")}
                      </label>
                      <select
                        id="ai-domain"
                        value={domainSlug}
                        onChange={(e) => {
                          clearMarker("domain");
                          setDomainSlug(e.target.value);
                        }}
                        className="glass-input w-full px-3 py-2 rounded-lg text-xs"
                      >
                        <option value="">Select a domain</option>
                        {domains.data?.map((d) => (
                          <option key={d.slug} value={d.slug}>{d.name}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="ai-subdomain" className="block text-xs font-medium text-slate-300 mb-1">
                        Research Area / Subdomain {renderMarker("subdomain")}
                      </label>
                      <input
                        id="ai-subdomain"
                        type="text"
                        value={subdomain}
                        onChange={(e) => {
                          clearMarker("subdomain");
                          setSubdomain(e.target.value);
                        }}
                        className="glass-input w-full px-3 py-2 rounded-lg text-xs"
                      />
                    </div>

                    <div>
                      <label htmlFor="ai-urgency" className="block text-xs font-medium text-slate-300 mb-1">
                        Urgency {renderMarker("urgency")}
                      </label>
                      <select
                        id="ai-urgency"
                        value={urgency}
                        onChange={(e) => {
                          clearMarker("urgency");
                          setUrgency(e.target.value as "low" | "medium" | "high" | "critical");
                        }}
                        className="glass-input w-full px-3 py-2 rounded-lg text-xs"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="critical">Critical</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="ai-geography" className="block text-xs font-medium text-slate-300 mb-1">
                        Geography {renderMarker("geography")}
                      </label>
                      <input
                        id="ai-geography"
                        type="text"
                        value={geography}
                        onChange={(e) => {
                          clearMarker("geography");
                          setGeography(e.target.value);
                        }}
                        placeholder="e.g., Rural communities, Tiruppur"
                        className="glass-input w-full px-3 py-2 rounded-lg text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="ai-stakeholders" className="block text-xs font-medium text-slate-300 mb-1">
                      Stakeholders (comma-separated) {renderMarker("stakeholders")}
                    </label>
                    <input
                      id="ai-stakeholders"
                      type="text"
                      value={stakeholdersRaw}
                      onChange={(e) => {
                        clearMarker("stakeholders");
                        setStakeholdersRaw(e.target.value);
                      }}
                      className="glass-input w-full px-3 py-2 rounded-lg text-xs"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-slate-300 mb-1.5">
                      Required Skills {renderMarker("skills")}
                    </span>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {requiredSkills.map((sk) => (
                        <span
                          key={sk}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-indigo-950/80 border border-indigo-500/40 text-indigo-100"
                        >
                          {sk}
                          <button
                            type="button"
                            aria-label={`Remove ${sk}`}
                            onClick={() => {
                              clearMarker("skills");
                              setRequiredSkills((prev) => prev.filter((x) => x !== sk));
                            }}
                            className="hover:text-rose-300"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newSkill}
                        onChange={(e) => setNewSkill(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && newSkill.trim()) {
                            e.preventDefault();
                            const val = newSkill.trim();
                            if (!requiredSkills.some((s) => s.toLowerCase() === val.toLowerCase())) {
                              clearMarker("skills");
                              setRequiredSkills((prev) => [...prev, val]);
                            }
                            setNewSkill("");
                          }
                        }}
                        placeholder="Add a skill and press Enter..."
                        className="glass-input flex-1 px-3 py-1.5 rounded-lg text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const val = newSkill.trim();
                          if (val && !requiredSkills.some((s) => s.toLowerCase() === val.toLowerCase())) {
                            clearMarker("skills");
                            setRequiredSkills((prev) => [...prev, val]);
                          }
                          setNewSkill("");
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
                      >
                        Add
                      </button>
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-slate-300 mb-1.5">
                      Suggested UN SDGs {renderMarker("sdgs")}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {sdgs.data?.map((s) => {
                        const active = selectedSdgs.includes(s.number);
                        return (
                          <button
                            key={s.number}
                            type="button"
                            onClick={() => toggleSdg(s.number)}
                            aria-pressed={active}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                              active
                                ? "bg-indigo-600 text-white border-indigo-400"
                                : "bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200"
                            }`}
                          >
                            SDG {s.number}: {s.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {!aiResult.structure.is_in_scope && (
                    <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 space-y-1">
                      <div className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-rose-300" aria-hidden="true" />
                        Possibly Out of Scope
                      </div>
                      <p>{aiResult.structure.out_of_scope_reason}</p>
                      <p className="text-rose-300/90">
                        You may edit your description and re-analyse, or still submit for human moderator review.
                      </p>
                    </div>
                  )}

                  {aiResult.structure.needs_clarification && aiResult.structure.clarification_questions.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 space-y-2">
                      <p className="text-xs font-semibold text-amber-200">
                        A few details would help match you faster:
                      </p>
                      {aiResult.structure.clarification_questions.map((q, idx) => (
                        <div key={idx} className="space-y-1">
                          <label className="block text-xs text-amber-100">{q}</label>
                          <input
                            type="text"
                            value={clarificationAnswers[idx] || ""}
                            onChange={(e) =>
                              setClarificationAnswers((prev) => ({ ...prev, [idx]: e.target.value }))
                            }
                            placeholder="Your answer..."
                            className="glass-input w-full px-3 py-1.5 rounded-lg text-xs"
                          />
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={handleReanalyseWithClarifications}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium"
                      >
                        Re-analyse with these answers
                      </button>
                    </div>
                  )}

                  {showHowDecided && (
                    <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-700/50 text-xs text-slate-300 space-y-2">
                      <div>
                        Variant: <code>{aiResult.meta.variant}</code> • Prompt: <code>{aiResult.meta.prompt_version}</code> • Model: <code>{aiResult.meta.model}</code>
                      </div>
                      {aiResult.meta.skill_matches.length > 0 && (
                        <div>
                          <span className="font-semibold text-slate-200">Skill catalogue matches:</span>
                          <ul className="list-disc pl-5 mt-1 space-y-0.5">
                            {aiResult.meta.skill_matches.map((m, i) => (
                              <li key={i}>
                                {m.raw} → {m.canonical || "(free text)"} ({m.band}, sim: {m.similarity.toFixed(2)})
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="prob-title" className="block text-sm font-medium text-slate-200 mb-1.5">
                  Challenge Title * {renderMarker("title")}
                </label>
                <input
                  id="prob-title"
                  type="text"
                  required
                  minLength={5}
                  value={title}
                  onChange={(e) => {
                    clearMarker("title");
                    setTitle(e.target.value);
                  }}
                  placeholder="e.g., Seasonal Fluoride Contamination in Village Handpumps"
                  className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>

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

              {AI_ENABLED && (
                <div className="pt-2 border-t border-slate-800/70">
                  <HowNexusReadsPanel text={description} defaultOpen={false} />
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-white">2. Domain, Geography &amp; Urgency</h2>

              {aiResult?.meta.domain_disagreement && aiResult.meta.alternative_domain && (
                <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Our language model and our search index suggest different domains. Please check the domain.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearMarker("domain");
                      setDomainSlug(aiResult.meta.alternative_domain!);
                    }}
                    className="px-2.5 py-1 rounded bg-amber-700 text-white font-medium"
                  >
                    Use {aiResult.meta.alternative_domain}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prob-domain" className="block text-sm font-medium text-slate-200 mb-1.5">
                    Primary Domain {renderMarker("domain")}
                  </label>
                  <select
                    id="prob-domain"
                    value={domainSlug}
                    onChange={(e) => {
                      clearMarker("domain");
                      setDomainSlug(e.target.value);
                    }}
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
                    Urgency {renderMarker("urgency")}
                  </label>
                  <select
                    id="prob-urgency"
                    value={urgency}
                    onChange={(e) => {
                      clearMarker("urgency");
                      setUrgency(e.target.value as "low" | "medium" | "high" | "critical");
                    }}
                    className="glass-input w-full px-3 py-2.5 rounded-xl text-sm"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                  {aiResult?.structure.urgency_reason && (
                    <p className="text-xs text-slate-400 mt-1">{aiResult.structure.urgency_reason}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prob-geo" className="block text-sm font-medium text-slate-200 mb-1.5">
                    Geography / Location {renderMarker("geography")}
                  </label>
                  <input
                    id="prob-geo"
                    type="text"
                    value={geography}
                    onChange={(e) => {
                      clearMarker("geography");
                      setGeography(e.target.value);
                    }}
                    placeholder="e.g., Nalgonda, Telangana, India"
                    className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="prob-subdomain" className="block text-sm font-medium text-slate-200 mb-1.5">
                    Subdomain {renderMarker("subdomain")}
                  </label>
                  <input
                    id="prob-subdomain"
                    type="text"
                    value={subdomain}
                    onChange={(e) => {
                      clearMarker("subdomain");
                      setSubdomain(e.target.value);
                    }}
                    placeholder="e.g., Drinking Water Quality"
                    className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prob-stakeholders" className="block text-sm font-medium text-slate-200 mb-1.5">
                  Stakeholders (comma-separated) {renderMarker("stakeholders")}
                </label>
                <input
                  id="prob-stakeholders"
                  type="text"
                  value={stakeholdersRaw}
                  onChange={(e) => {
                    clearMarker("stakeholders");
                    setStakeholdersRaw(e.target.value);
                  }}
                  placeholder="Village Council, Primary Schools, District Water Board"
                  className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>

              {requiredSkills.length > 0 && (
                <div>
                  <span className="block text-sm font-medium text-slate-200 mb-1.5">
                    Required Skills {renderMarker("skills")}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {requiredSkills.map((sk) => {
                      const matchInfo = aiResult?.meta.skill_matches.find(
                        (m) => (m.canonical?.toLowerCase() || m.raw.toLowerCase()) === sk.toLowerCase()
                      );
                      return (
                        <span
                          key={sk}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-indigo-950/80 border border-indigo-500/40 text-indigo-100"
                        >
                          {sk}
                          {matchInfo && (
                            <span className="text-[10px] opacity-75">({matchInfo.band})</span>
                          )}
                          <button
                            type="button"
                            aria-label={`Remove ${sk}`}
                            onClick={() => {
                              clearMarker("skills");
                              setRequiredSkills((prev) => prev.filter((x) => x !== sk));
                            }}
                            className="hover:text-rose-300"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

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
                <span className="block text-sm font-medium text-slate-200 mb-2">
                  Select Relevant SDGs {renderMarker("sdgs")}
                </span>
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
                  onChange={(e) =>
                    setVisibility(
                      e.target.value as "public" | "private" | "organisation_only" | "restricted_collaboration"
                    )
                  }
                  className="glass-input w-full px-3 py-2.5 rounded-xl text-sm"
                >
                  <option value="private">Private (visible only to you and audited admins)</option>
                  <option value="organisation_only">Organisation-only (members of your organisation)</option>
                  <option value="restricted_collaboration">Restricted Collaboration (invited collaborators only)</option>
                  <option value="public">Public Discovery (challenge text discoverable; raw attachments stay restricted)</option>
                </select>
              </div>

              {AI_ENABLED && (
                <RelatedChallengesPanel
                  mode="presubmit"
                  sourceProblemId={submissionId}
                  title={title}
                  description={description}
                  domain={domainSlug}
                  subdomain={subdomain}
                  geography={geography}
                  stakeholders={stakeholdersRaw.split(",").map((s) => s.trim()).filter(Boolean)}
                  requiredSkills={requiredSkills}
                  sdgTags={selectedSdgs}
                  desiredOutcome={desiredOutcome}
                />
              )}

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
