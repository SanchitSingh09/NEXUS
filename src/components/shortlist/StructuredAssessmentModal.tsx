"use client";

import React, { useState } from "react";
import { X, Check, Award, AlertCircle } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassPrimitives";
import { apiClient } from "@/lib/api/client";

type AssessmentData = {
  researchRelevance?: number | null;
  methodologicalFit?: number | null;
  practicalExperience?: number | null;
  evidenceStrength?: number | null;
  interdisciplinaryValue?: number | null;
  overallImpression?: number | null;
  qualitativeComment?: string | null;
};

type StructuredAssessmentModalProps = {
  shortlistItemId: string;
  candidateName: string;
  existingAssessment?: AssessmentData | null;
  onClose: () => void;
  onSaved: () => void;
};

const CRITERIA = [
  { key: "researchRelevance", label: "Research Relevance", desc: "Alignment of past publications, research domains, and theoretical depth with challenge objectives" },
  { key: "methodologicalFit", label: "Methodological Fit", desc: "Suitability of research methods, experimental techniques, or analytical approaches" },
  { key: "practicalExperience", label: "Practical Implementation Experience", desc: "Demonstrated track record of deploying solutions, working with stakeholders, or translational work" },
  { key: "evidenceStrength", label: "Evidence Strength & Attribution", desc: "Quality and confidence of verified publications, external records, and validated outputs" },
  { key: "interdisciplinaryValue", label: "Interdisciplinary Contribution", desc: "Ability to span multiple domains or complement team requirements beyond narrow sub-disciplines" },
  { key: "overallImpression", label: "Overall Evaluator Impression", desc: "Holistic evaluation of candidate suitability for this specific challenge initiative" },
] as const;

export function StructuredAssessmentModal({
  shortlistItemId,
  candidateName,
  existingAssessment,
  onClose,
  onSaved,
}: StructuredAssessmentModalProps) {
  const [ratings, setRatings] = useState<Record<string, number | null>>({
    researchRelevance: existingAssessment?.researchRelevance ?? null,
    methodologicalFit: existingAssessment?.methodologicalFit ?? null,
    practicalExperience: existingAssessment?.practicalExperience ?? null,
    evidenceStrength: existingAssessment?.evidenceStrength ?? null,
    interdisciplinaryValue: existingAssessment?.interdisciplinaryValue ?? null,
    overallImpression: existingAssessment?.overallImpression ?? null,
  });
  const [comment, setComment] = useState(existingAssessment?.qualitativeComment ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRatingChange = (key: string, val: number) => {
    setRatings((prev) => ({
      ...prev,
      [key]: prev[key] === val ? null : val,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    setSaving(true);
    setError(null);

    try {
      await apiClient.put(`/shortlists/items/${shortlistItemId}/assessment`, {
        researchRelevance: ratings.researchRelevance,
        methodologicalFit: ratings.methodologicalFit,
        practicalExperience: ratings.practicalExperience,
        evidenceStrength: ratings.evidenceStrength,
        interdisciplinaryValue: ratings.interdisciplinaryValue,
        overallImpression: ratings.overallImpression,
        qualitativeComment: comment.trim() || null,
      });
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save assessment");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <GlassCard className="w-full max-w-2xl max-h-[90vh] flex flex-col p-6 space-y-5 border-violet-500/30 shadow-2xl bg-slate-900/95 overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-100">Structured Evaluator Assessment</h3>
              <p className="text-xs text-slate-400">Candidate: {candidateName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Notice */}
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-800/50 border border-slate-700/60 text-xs text-slate-300">
          <AlertCircle className="w-4 h-4 text-indigo-400 flex-shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            These ratings represent your challenge team&apos;s qualitative human assessment (1 = Limited, 5 = Exceptional). They are stored privately for team evaluation and do not alter the platform&apos;s algorithmic match score.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Rating Criteria Form */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto space-y-4 pr-1">
          {CRITERIA.map((criterion) => {
            const currentVal = ratings[criterion.key];
            return (
              <div
                key={criterion.key}
                className="p-3.5 rounded-xl bg-slate-950/40 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5 max-w-sm">
                  <div className="text-xs font-semibold text-slate-200">{criterion.label}</div>
                  <div className="text-[11px] text-slate-400 leading-tight">{criterion.desc}</div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => handleRatingChange(criterion.key, star)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold transition-all ${
                        currentVal && currentVal >= star
                          ? "bg-indigo-600 text-white shadow-md shadow-indigo-900/40"
                          : "bg-slate-800/80 text-slate-400 hover:bg-slate-700 hover:text-slate-200"
                      }`}
                      title={`${star} of 5`}
                    >
                      {star}
                    </button>
                  ))}
                  {currentVal && (
                    <button
                      type="button"
                      onClick={() => handleRatingChange(criterion.key, currentVal)}
                      className="ml-1 text-[11px] text-slate-500 hover:text-slate-300"
                      title="Clear rating"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Qualitative Comment */}
          <div className="space-y-1.5 pt-1">
            <label className="block text-xs font-medium text-slate-300">
              Evaluator Rationale &amp; Qualitative Assessment <span className="text-slate-500">(Optional)</span>
            </label>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Explain how this candidate fits your challenge roadmap, potential leadership role, or complementary dynamics..."
              rows={3}
              className="w-full p-3 rounded-xl bg-slate-950/60 border border-slate-700/80 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500/80 transition-colors resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 border border-slate-700 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-950/50 transition-colors flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? "Saving..." : "Save Assessment"}
            </button>
          </div>
        </form>
      </GlassCard>
    </div>
  );
}
