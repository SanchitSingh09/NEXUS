"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Edit3,
  HelpCircle,
  Loader2,
  RefreshCw,
  Save,
  SkipForward,
  Sparkles,
  X,
} from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { StatusBadge } from "@/components/ui/GlassPrimitives";

type QuestionInputType =
  | "free_text"
  | "single_select"
  | "multi_select"
  | "numeric_approx"
  | "optional_geography"
  | "existing_efforts";

type GuidedQuestion = {
  question_id: string;
  question_text: string;
  purpose: string;
  relevance_explanation: string;
  input_type: QuestionInputType;
  required: boolean;
  can_skip: boolean;
  suggested_choices: string[];
  validation_hint?: string | null;
  associated_gap: string;
  priority: "essential_clarification" | "high_value_context" | "optional_enhancement";
};

type AssessResponse = {
  guided_session_id: string;
  assessment_status: string;
  assessment_summary: string;
  identified_gaps: string[];
  questions: GuidedQuestion[];
  should_stop_questioning: boolean;
};

type ImproveResponse = {
  improved_description: string;
  change_summary: string[];
  uncertainty_notes: string[];
  readiness_status: string;
  readiness_summary: string;
};

export function GuidedChallengeAssistant({
  description,
  submissionId,
  languageCode = "en",
  onApplyDescription,
}: {
  description: string;
  submissionId: string | null;
  languageCode?: string;
  onApplyDescription: (text: string, andAnalyze: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<"idle" | "questioning" | "review">("idle");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [guidedSessionId, setGuidedSessionId] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<AssessResponse | null>(null);
  const [questions, setQuestions] = useState<GuidedQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [skippedIds, setSkippedIds] = useState<Set<string>>(new Set());

  const [improved, setImproved] = useState<ImproveResponse | null>(null);
  const [isEditingImproved, setIsEditingImproved] = useState(false);
  const [editedImprovedText, setEditedImprovedText] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  const canStart = description.trim().length >= 20;

  const startGuidance = async () => {
    if (!canStart) return;
    setOpen(true);
    setLoading(true);
    setErrorMsg(null);
    setSavedNotice(false);

    try {
      const res = await apiClient.post<AssessResponse>("/guided/assess", {
        guidedSessionId,
        submissionId,
        description,
        languageCode,
        previousQa: [],
        roundNumber: 1,
      });
      setGuidedSessionId(res.data.guided_session_id);
      setAssessment(res.data);
      setQuestions(res.data.questions);
      setCurrentIdx(0);

      if (res.data.should_stop_questioning || res.data.questions.length === 0) {
        await generateImproved(res.data.guided_session_id, res.data.questions, answers, skippedIds);
      } else {
        setStage("questioning");
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Guided assistant is temporarily unavailable. You can continue submitting manually."
      );
      setStage("idle");
    } finally {
      setLoading(false);
    }
  };

  const generateImproved = async (
    sid: string | null,
    qs: GuidedQuestion[],
    ansMap: Record<string, string>,
    skipSet: Set<string>,
    forceReprocess = false
  ) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qaPairs = qs.map((q) => ({
        question_id: q.question_id,
        question_text: q.question_text,
        answer: ansMap[q.question_id] || "",
        skipped: skipSet.has(q.question_id),
      }));
      const res = await apiClient.post<ImproveResponse>("/guided/improve", {
        guidedSessionId: sid,
        description,
        languageCode,
        qaPairs,
        forceReprocess,
      });
      setImproved(res.data);
      setEditedImprovedText(res.data.improved_description);
      setStage("review");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Could not generate improved description. Your original description and answers are preserved."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAndExit = async () => {
    if (guidedSessionId) {
      await apiClient
        .patch(`/guided/${guidedSessionId}`, {
          answers,
          skippedQuestionIds: Array.from(skippedIds),
          status: "active",
        })
        .catch(() => {});
    }
    setSavedNotice(true);
    setOpen(false);
  };

  const handleConfirm = async (mode: "accepted_improved" | "kept_original" | "edited", text: string, andAnalyze: boolean) => {
    if (guidedSessionId) {
      await apiClient
        .patch(`/guided/${guidedSessionId}`, {
          confirmationStatus: mode,
          userEditedDescription: mode === "edited" ? text : null,
          status: "completed",
        })
        .catch(() => {});
    }
    onApplyDescription(text, andAnalyze);
    setOpen(false);
  };

  const activeQ = questions[currentIdx];

  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={!canStart || loading}
        onClick={() => void startGuidance()}
        title={canStart ? "Get adaptive AI follow-up questions to strengthen your challenge" : "Enter at least 20 characters first"}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-700/80 hover:bg-violet-600 disabled:opacity-40 text-white text-xs font-medium border border-violet-400/40 transition-colors"
      >
        {loading && !open ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Compass className="w-3.5 h-3.5" />}
        Improve My Challenge with AI
      </button>

      {savedNotice && !open && (
        <span className="ml-2 text-[11px] text-emerald-300">Guided progress saved.</span>
      )}

      {open && (
        <div className="p-4 rounded-2xl bg-slate-950/90 border border-violet-500/40 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-300" />
                Let&apos;s Understand Your Challenge Better
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Answer a few relevant questions to help NEXUS Match understand the problem, its context, and the
                expertise that could contribute to addressing it.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close guided assistant"
              className="p-1 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {assessment && (
            <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-slate-200">{assessment.assessment_summary}</div>
              <StatusBadge label={assessment.assessment_status.replaceAll("_", " ")} variant="info" />
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-rose-200 bg-rose-950/60 border border-rose-500/40 rounded-xl px-3 py-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {loading && (
            <div className="py-6 text-center text-xs text-violet-200 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Processing your challenge context...
            </div>
          )}

          {/* Conversational Questioning Stage */}
          {!loading && stage === "questioning" && activeQ && (
            <div className="p-4 rounded-xl bg-slate-900/75 border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-300 font-medium">
                  Question {currentIdx + 1} of {questions.length} (adaptive to your answers)
                </span>
                <div className="flex items-center gap-1.5">
                  <StatusBadge label={activeQ.priority.replaceAll("_", " ")} variant="info" />
                  <StatusBadge label={activeQ.required ? "Recommended" : "Optional"} variant="neutral" />
                </div>
              </div>

              <div className="text-sm font-medium text-white">{activeQ.question_text}</div>

              {activeQ.relevance_explanation && (
                <div className="flex items-start gap-1.5 text-[11px] text-slate-400">
                  <HelpCircle className="w-3.5 h-3.5 text-violet-300 shrink-0 mt-0.5" />
                  <span>Why this matters: {activeQ.relevance_explanation}</span>
                </div>
              )}

              {/* Adaptive Input Controls */}
              {activeQ.input_type === "single_select" && activeQ.suggested_choices.length > 0 ? (
                <div className="space-y-1.5">
                  {activeQ.suggested_choices.map((choice) => (
                    <label
                      key={choice}
                      className="flex items-center gap-2 p-2 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 cursor-pointer hover:border-violet-500/40"
                    >
                      <input
                        type="radio"
                        name={activeQ.question_id}
                        checked={answers[activeQ.question_id] === choice}
                        onChange={() => {
                          setSkippedIds((prev) => {
                            const n = new Set(prev);
                            n.delete(activeQ.question_id);
                            return n;
                          });
                          setAnswers((prev) => ({ ...prev, [activeQ.question_id]: choice }));
                        }}
                      />
                      <span>{choice}</span>
                    </label>
                  ))}
                </div>
              ) : activeQ.input_type === "multi_select" && activeQ.suggested_choices.length > 0 ? (
                <div className="space-y-1.5">
                  {activeQ.suggested_choices.map((choice) => {
                    const selected = (answers[activeQ.question_id] || "")
                      .split(", ")
                      .filter(Boolean);
                    const checked = selected.includes(choice);
                    return (
                      <label
                        key={choice}
                        className="flex items-center gap-2 p-2 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 cursor-pointer hover:border-violet-500/40"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = checked ? selected.filter((x) => x !== choice) : [...selected, choice];
                            setAnswers((prev) => ({ ...prev, [activeQ.question_id]: next.join(", ") }));
                          }}
                        />
                        <span>{choice}</span>
                      </label>
                    );
                  })}
                </div>
              ) : activeQ.input_type === "optional_geography" ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={answers[activeQ.question_id] || ""}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [activeQ.question_id]: e.target.value }))}
                    placeholder="District, city, region, or 'Not yet determined' (no personal addresses)"
                    className="glass-input w-full px-3 py-2 rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => ({ ...prev, [activeQ.question_id]: "Location not yet determined" }))
                    }
                    className="text-[11px] text-violet-300 hover:underline"
                  >
                    Mark as not yet determined
                  </button>
                </div>
              ) : (
                <div className="space-y-1">
                  <textarea
                    rows={3}
                    value={answers[activeQ.question_id] || ""}
                    onChange={(e) => {
                      setSkippedIds((prev) => {
                        const n = new Set(prev);
                        n.delete(activeQ.question_id);
                        return n;
                      });
                      setAnswers((prev) => ({ ...prev, [activeQ.question_id]: e.target.value }));
                    }}
                    placeholder={
                      activeQ.input_type === "numeric_approx"
                        ? "Enter an approximate number, range, or estimate (an estimate is completely fine)..."
                        : activeQ.validation_hint || "Explain in your own words..."
                    }
                    className="glass-input w-full px-3 py-2 rounded-lg text-xs"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentIdx === 0}
                    onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-200 inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Previous
                  </button>
                  {activeQ.can_skip && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextSkip = new Set(skippedIds);
                        nextSkip.add(activeQ.question_id);
                        setSkippedIds(nextSkip);
                        if (currentIdx < questions.length - 1) {
                          setCurrentIdx((i) => i + 1);
                        } else {
                          void generateImproved(guidedSessionId, questions, answers, nextSkip);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 inline-flex items-center gap-1"
                    >
                      <SkipForward className="w-3.5 h-3.5" /> Skip
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSaveAndExit()}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white inline-flex items-center gap-1"
                  >
                    <Save className="w-3.5 h-3.5" /> Save & Exit
                  </button>
                  <button
                    type="button"
                    onClick={() => void generateImproved(guidedSessionId, questions, answers, skippedIds)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-violet-200"
                  >
                    Finish with Current Information
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (currentIdx < questions.length - 1) {
                        setCurrentIdx((i) => i + 1);
                      } else {
                        void generateImproved(guidedSessionId, questions, answers, skippedIds);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    {currentIdx < questions.length - 1 ? "Continue" : "Generate Improved Description"}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Before-and-After Review Interface */}
          {!loading && stage === "review" && improved && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-violet-200">Research-Readiness Assessment</span>
                  <StatusBadge label={improved.readiness_status.replaceAll("_", " ")} variant="success" />
                </div>
                <p className="text-slate-300">{improved.readiness_summary}</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
                  <div className="text-xs font-semibold text-slate-300">Original Description (Preserved)</div>
                  <div className="text-xs text-slate-300 whitespace-pre-wrap max-h-48 overflow-y-auto">
                    {description}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/90 border border-violet-500/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">AI-Improved Description</span>
                    <button
                      type="button"
                      onClick={() => setIsEditingImproved((v) => !v)}
                      className="text-[11px] text-violet-300 hover:underline inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3 h-3" /> {isEditingImproved ? "Preview" : "Edit Manually"}
                    </button>
                  </div>
                  {isEditingImproved ? (
                    <textarea
                      rows={6}
                      value={editedImprovedText}
                      onChange={(e) => setEditedImprovedText(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-violet-500/50 p-2 text-xs text-slate-100"
                    />
                  ) : (
                    <div className="text-xs text-slate-100 whitespace-pre-wrap max-h-48 overflow-y-auto">
                      {editedImprovedText}
                    </div>
                  )}
                </div>
              </div>

              {(improved.change_summary.length > 0 || improved.uncertainty_notes.length > 0) && (
                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-[11px] text-slate-300 space-y-1">
                  {improved.change_summary.length > 0 && (
                    <div>
                      <strong className="text-slate-200">Changes made: </strong>
                      {improved.change_summary.join(" · ")}
                    </div>
                  )}
                  {improved.uncertainty_notes.length > 0 && (
                    <div className="text-amber-200">
                      <strong>Remaining uncertainty: </strong>
                      {improved.uncertainty_notes.join(" · ")}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    void handleConfirm(
                      editedImprovedText !== improved.improved_description ? "edited" : "accepted_improved",
                      editedImprovedText,
                      false
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Use Improved Description
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirm("kept_original", description, false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
                >
                  Keep Original Description
                </button>
                <button
                  type="button"
                  onClick={() => void generateImproved(guidedSessionId, questions, answers, skippedIds, true)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Regenerate
                </button>
                {questions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setStage("questioning")}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
                  >
                    Review Missing Information
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void handleConfirm(
                      editedImprovedText !== improved.improved_description ? "edited" : "accepted_improved",
                      editedImprovedText,
                      true
                    )
                  }
                  className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Continue to Analysis
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
