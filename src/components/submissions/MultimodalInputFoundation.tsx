"use client";

import React, { useState } from "react";
import { FileText, Image as ImageIcon, Mic, Type, Upload, Trash2, Download, AlertCircle } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { StatusBadge } from "@/components/ui/GlassPrimitives";
import type { InputMethod, SubmissionProcessingStatus } from "@/lib/submissions/types";
import { ScanHandwrittenNotes } from "./ScanHandwrittenNotes";
import { DocumentUploadWorkspace } from "./DocumentUploadWorkspace";

export type SubmissionAssetSummary = {
  id: string;
  originalFilename: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  inputCategory: Exclude<InputMethod, "text">;
  uploadStatus: SubmissionProcessingStatus;
  processingStatus: SubmissionProcessingStatus;
  processingError?: string | null;
  uploadedAt: string;
};

const INPUT_METHODS: Array<{
  id: InputMethod;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accept?: string;
}> = [
  { id: "text", label: "Written Description", subtitle: "Direct text entry (active)", icon: Type },
  {
    id: "image",
    label: "Scan Handwritten Notes",
    subtitle: "Photo / camera OCR (active)",
    icon: ImageIcon,
    accept: "image/png,image/jpeg,image/webp",
  },
  {
    id: "document",
    label: "Upload Documents",
    subtitle: "PDF, DOCX, PPTX, XLSX, TXT, MD (active)",
    icon: FileText,
    accept: ".pdf,.docx,.pptx,.xlsx,.txt,.md",
  },
  {
    id: "voice",
    label: "Voice Recording",
    subtitle: "Upload WAV/MP3/OGG/WEBM/M4A (STT in Phase 2)",
    icon: Mic,
    accept: "audio/wav,audio/mpeg,audio/ogg,audio/webm,audio/mp4,.m4a",
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MultimodalInputFoundation({
  submissionId,
  inputMethod,
  onInputMethodChange,
  assets,
  onAssetsChange,
  ensureDraftSubmission,
  onConfirmTranscription,
}: {
  submissionId: string | null;
  inputMethod: InputMethod;
  onInputMethodChange: (method: InputMethod) => void;
  assets: SubmissionAssetSummary[];
  onAssetsChange: React.Dispatch<React.SetStateAction<SubmissionAssetSummary[]>>;
  ensureDraftSubmission: (method: InputMethod) => Promise<string>;
  onConfirmTranscription?: (confirmedText: string, runAiAnalysis: boolean) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const activeSpec = INPUT_METHODS.find((m) => m.id === inputMethod) || INPUT_METHODS[0];

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || inputMethod === "text") return;

    setUploading(true);
    setUploadError(null);
    try {
      const sid = submissionId || (await ensureDraftSubmission(inputMethod));
      const form = new FormData();
      form.append("file", file);
      form.append("inputCategory", inputMethod);
      const res = await apiClient.post<SubmissionAssetSummary>(`/submissions/${sid}/assets`, form);
      onAssetsChange((prev) => {
        if (prev.some((a) => a.id === res.data.id)) return prev;
        return [res.data, ...prev];
      });
    } catch (err) {
      setUploadError(
        err instanceof ApiClientError ? err.message : "Could not upload attachment. Please check file type and size."
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveAsset = async (assetId: string) => {
    if (!submissionId) return;
    try {
      await apiClient.delete(`/submissions/${submissionId}/assets/${assetId}`);
      onAssetsChange((prev) => prev.filter((a) => a.id !== assetId));
    } catch (err) {
      setUploadError(err instanceof ApiClientError ? err.message : "Could not remove attachment.");
    }
  };

  return (
    <div className="space-y-3 p-4 rounded-xl bg-slate-900/55 border border-slate-700/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-200">Submission Input Method</span>
        <StatusBadge label="Multimodal Foundation" variant="info" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Challenge input method">
        {INPUT_METHODS.map((m) => {
          const Icon = m.icon;
          const active = inputMethod === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                setUploadError(null);
                onInputMethodChange(m.id);
              }}
              className={`p-2.5 rounded-xl border text-left transition-colors ${
                active
                  ? "bg-indigo-600/25 border-indigo-400 text-white"
                  : "bg-slate-950/50 border-slate-800 text-slate-300 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <Icon className="w-3.5 h-3.5 text-indigo-300 shrink-0" aria-hidden="true" />
                <span className="truncate">{m.label}</span>
              </div>
              <p className="text-[10px] text-slate-400 mt-1 leading-tight">{m.subtitle}</p>
            </button>
          );
        })}
      </div>

      {inputMethod === "image" && (
        <ScanHandwrittenNotes
          submissionId={submissionId}
          assets={assets}
          onAssetsChange={onAssetsChange}
          ensureDraftSubmission={(m) => ensureDraftSubmission(m)}
          onConfirmTranscription={(txt, andAnalyse) => onConfirmTranscription?.(txt, andAnalyse)}
        />
      )}

      {inputMethod === "document" && (
        <DocumentUploadWorkspace
          submissionId={submissionId}
          assets={assets}
          onAssetsChange={onAssetsChange}
          ensureDraftSubmission={(m) => ensureDraftSubmission(m)}
          onConfirmTranscription={(txt, andAnalyse) => onConfirmTranscription?.(txt, andAnalyse)}
        />
      )}

      {inputMethod === "voice" && (
        <div className="p-3 rounded-xl bg-slate-950/60 border border-dashed border-indigo-500/40 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-300">
              Attach source files for your challenge ({activeSpec.label}). Automated speech-to-text will connect in Phase 4; you can attach files and enter or edit your description below.
            </div>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {uploading ? "Uploading..." : "Attach File"}
              <input
                type="file"
                accept={activeSpec.accept}
                disabled={uploading}
                onChange={(e) => void handleFileUpload(e)}
                className="sr-only"
              />
            </label>
          </div>

          {uploadError && (
            <div role="alert" className="flex items-center gap-2 text-xs text-rose-300 bg-rose-950/50 border border-rose-500/40 rounded-lg px-2.5 py-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{uploadError}</span>
            </div>
          )}
        </div>
      )}

      {assets.length > 0 && (
        <ul className="space-y-1.5">
          {assets.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 text-xs"
            >
              <div className="min-w-0">
                <span className="font-medium text-white truncate block">{a.originalFilename}</span>
                <span className="text-[11px] text-slate-400">
                  {a.inputCategory} · {a.mimeType} · {formatBytes(a.sizeBytes)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge label={a.processingStatus} variant={a.processingStatus === "failed" ? "danger" : "success"} />
                {submissionId && (
                  <a
                    href={`/api/v1/submissions/${submissionId}/assets/${a.id}?download=1`}
                    className="p-1 text-slate-300 hover:text-white"
                    aria-label={`Download ${a.originalFilename}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void handleRemoveAsset(a.id)}
                  className="p-1 text-slate-400 hover:text-rose-300"
                  aria-label={`Remove ${a.originalFilename}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
