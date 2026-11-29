"use client";

import React, { useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  RefreshCw,
  RotateCw,
  Sparkles,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
  X,
} from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { StatusBadge } from "@/components/ui/GlassPrimitives";
import type { SubmissionAssetSummary } from "./MultimodalInputFoundation";

type TranscribedPage = {
  page_number: number;
  asset_id?: string | null;
  transcribed_text: string;
  uncertain_portions: string[];
  unreadable_sections: string[];
  quality_notes: string[];
};

type TranscriptionResponse = {
  analysis_id: string;
  transcription: {
    extraction_status: "success" | "partial_success" | "unreadable_image" | "unsupported_content";
    language_detected: string;
    combined_transcription: string;
    pages: TranscribedPage[];
    warnings: string[];
  };
  warnings: string[];
  meta: {
    model: string;
    tokens_in: number;
    tokens_out: number;
    latency_ms: number;
  };
};

const MAX_IMAGE_PAGES = 5;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ScanHandwrittenNotes({
  submissionId,
  assets,
  onAssetsChange,
  ensureDraftSubmission,
  onConfirmTranscription,
}: {
  submissionId: string | null;
  assets: SubmissionAssetSummary[];
  onAssetsChange: React.Dispatch<React.SetStateAction<SubmissionAssetSummary[]>>;
  ensureDraftSubmission: (method: "image") => Promise<string>;
  onConfirmTranscription: (confirmedText: string, runAiAnalysis: boolean) => void;
}) {
  const imageAssets = assets.filter((a) => a.inputCategory === "image");

  const [uploading, setUploading] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rotations, setRotations] = useState<Record<string, number>>({});

  // Camera modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Side-by-side review state
  const [transcriptionData, setTranscriptionData] = useState<TranscriptionResponse | null>(null);
  const [editedText, setEditedText] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [zoom, setZoom] = useState(1);

  const uploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const remaining = MAX_IMAGE_PAGES - imageAssets.length;
    if (remaining <= 0) {
      setError(`Maximum ${MAX_IMAGE_PAGES} handwritten pages allowed per submission.`);
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const sid = submissionId || (await ensureDraftSubmission("image"));
      for (const file of files.slice(0, remaining)) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("inputCategory", "image");
        const res = await apiClient.post<SubmissionAssetSummary>(`/submissions/${sid}/assets`, fd);
        onAssetsChange((prev) => {
          if (prev.some((a) => a.id === res.data.id)) return prev;
          return [...prev, res.data];
        });
      }
      setConfirmed(false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const ref = err.requestId ? ` (Ref: ${err.requestId.slice(0, 8)})` : "";
        if (err.status >= 500) {
          setError(`Upload service encountered a server error${ref}. Please try again.`);
        } else {
          setError(`${err.message}${ref}`);
        }
      } else {
        setError("Image upload failed. Supported formats: PNG, JPEG, WebP (up to 15 MB).");
      }
    } finally {
      setUploading(false);
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };

  const openCamera = async () => {
    setCameraError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is not supported in this browser. Use Browse Files instead.");
      setCameraOpen(true);
      return;
    }
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError("Camera permission was denied or no rear camera is available. You can still upload a photo file.");
    }
  };

  const capturePhoto = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (blob) {
      const file = new File([blob], `handwritten-page-${imageAssets.length + 1}.jpg`, { type: "image/jpeg" });
      stopCamera();
      await uploadFiles([file]);
    }
  };

  const persistOrderAndRotations = async (ordered: SubmissionAssetSummary[], nextRot: Record<string, number>) => {
    if (!submissionId || ordered.length === 0) return;
    await apiClient.patch(`/submissions/${submissionId}/assets/reorder`, {
      orderedAssetIds: ordered.map((a) => a.id),
      rotations: nextRot,
    }).catch(() => {});
  };

  const movePage = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= imageAssets.length) return;
    const reorderedImages = [...imageAssets];
    const [moved] = reorderedImages.splice(idx, 1);
    reorderedImages.splice(target, 0, moved);
    const nonImages = assets.filter((a) => a.inputCategory !== "image");
    onAssetsChange([...nonImages, ...reorderedImages]);
    await persistOrderAndRotations(reorderedImages, rotations);
  };

  const rotatePage = async (assetId: string) => {
    const nextRot = { ...rotations, [assetId]: ((rotations[assetId] || 0) + 90) % 360 };
    setRotations(nextRot);
    await persistOrderAndRotations(imageAssets, nextRot);
  };

  const removePage = async (assetId: string) => {
    if (!submissionId) return;
    try {
      await apiClient.delete(`/submissions/${submissionId}/assets/${assetId}`);
      onAssetsChange((prev) => prev.filter((a) => a.id !== assetId));
      setConfirmed(false);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not remove page.");
    }
  };

  const runTranscription = async () => {
    if (!submissionId || imageAssets.length === 0) return;
    setTranscribing(true);
    setError(null);
    try {
      await persistOrderAndRotations(imageAssets, rotations);
      const res = await apiClient.post<TranscriptionResponse>(`/submissions/${submissionId}/transcribe`, {});
      setTranscriptionData(res.data);
      setEditedText(res.data.transcription.combined_transcription);
      setConfirmed(false);
      setActivePageIdx(0);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Handwriting transcription is temporarily unavailable. Your uploaded images are preserved."
      );
    } finally {
      setTranscribing(false);
    }
  };

  const handleConfirm = async (andAnalyse: boolean) => {
    if (!submissionId || !editedText.trim()) return;
    setError(null);
    try {
      await apiClient.patch(`/submissions/${submissionId}`, {
        userConfirmedText: editedText.trim(),
        description: editedText.trim(),
        processingStatus: "ready_for_analysis",
      });
      setConfirmed(true);
      onConfirmTranscription(editedText.trim(), andAnalyse);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to save confirmed transcription.");
    }
  };

  const activeAsset = imageAssets[activePageIdx] || imageAssets[0];
  const activePageData = transcriptionData?.transcription.pages[activePageIdx];

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-slate-950/60 border border-indigo-500/30 space-y-3">
        <p className="text-xs text-slate-200 leading-relaxed">
          Have you written your challenge on paper? Upload a photograph or capture it using your camera. NEXUS Match will extract the text and help you turn it into a structured societal challenge.
        </p>

        {/* Photography guidance + privacy disclosure */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-slate-300 bg-slate-900/70 p-3 rounded-lg border border-slate-800">
          <div>
            <p className="font-semibold text-slate-200 mb-1">Upload a clear photograph of your handwritten challenge:</p>
            <ul className="list-disc pl-4 space-y-0.5 text-slate-400">
              <li>Keep the entire page inside the frame from directly above</li>
              <li>Use bright, even lighting and avoid shadows or glare</li>
              <li>Keep the paper flat with clear, uncropped handwriting</li>
            </ul>
          </div>
          <div className="text-slate-400">
            <p className="font-semibold text-slate-200 mb-1">Privacy &amp; Format Notice</p>
            <p>
              Supported: PNG, JPEG, WebP (max 15 MB per image, up to {MAX_IMAGE_PAGES} pages). Images are processed via Google Gemini API — do not upload identity documents or sensitive personal records.
            </p>
          </div>
        </div>

        {/* Drag & drop + Browse + Take Photo */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (e.dataTransfer.files?.length) void uploadFiles(e.dataTransfer.files);
          }}
          className={`p-5 rounded-xl border-2 border-dashed text-center space-y-3 transition-colors ${
            dragActive ? "border-indigo-400 bg-indigo-950/30" : "border-slate-700 bg-slate-900/40"
          }`}
        >
          <p className="text-xs text-slate-300">
            Drag and drop handwritten page images here, or choose an option below ({imageAssets.length}/{MAX_IMAGE_PAGES} pages):
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {uploading ? "Uploading..." : "Browse Files"}
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                disabled={uploading || imageAssets.length >= MAX_IMAGE_PAGES}
                onChange={(e) => {
                  if (e.target.files?.length) void uploadFiles(e.target.files);
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              disabled={uploading || imageAssets.length >= MAX_IMAGE_PAGES}
              onClick={() => void openCamera()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-medium disabled:opacity-40"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              Take Photo
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Ordered Page List */}
        {imageAssets.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200">Uploaded Pages ({imageAssets.length})</span>
              <button
                type="button"
                disabled={transcribing || uploading}
                onClick={() => void runTranscription()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-medium"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                {transcribing ? "Extracting Handwritten Text..." : transcriptionData ? "Reprocess Images" : "Extract Handwritten Text"}
              </button>
            </div>

            <ul className="space-y-2">
              {imageAssets.map((a, idx) => (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-900/75 border border-slate-800 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {submissionId && (
                      <img
                        src={`/api/v1/submissions/${submissionId}/assets/${a.id}?inline=1`}
                        alt={`Page ${idx + 1}: ${a.originalFilename}`}
                        className="w-12 h-12 object-cover rounded border border-slate-700 shrink-0"
                        style={{ transform: `rotate(${rotations[a.id] || 0}deg)` }}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <StatusBadge label={`Page ${idx + 1}`} variant="info" />
                        <span className="font-medium text-white truncate">{a.originalFilename}</span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {formatBytes(a.sizeBytes)} · {a.processingStatus.replace(/_/g, " ")}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void movePage(idx, -1)}
                      aria-label={`Move Page ${idx + 1} up`}
                      className="p-1.5 rounded hover:bg-slate-800 disabled:opacity-30 text-slate-300"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === imageAssets.length - 1}
                      onClick={() => void movePage(idx, 1)}
                      aria-label={`Move Page ${idx + 1} down`}
                      className="p-1.5 rounded hover:bg-slate-800 disabled:opacity-30 text-slate-300"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void rotatePage(a.id)}
                      aria-label={`Rotate Page ${idx + 1}`}
                      className="p-1.5 rounded hover:bg-slate-800 text-slate-300"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void removePage(a.id)}
                      aria-label={`Remove Page ${idx + 1}`}
                      className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Camera Capture Modal */}
      {cameraOpen && (
        <div role="dialog" aria-modal="true" aria-label="Capture handwritten page" className="p-4 rounded-xl bg-slate-900 border border-indigo-400/50 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">Camera Capture</span>
            <button type="button" onClick={stopCamera} aria-label="Close camera" className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
          {cameraError ? (
            <p className="text-xs text-amber-200">{cameraError}</p>
          ) : (
            <>
              <video ref={videoRef} autoPlay playsInline className="w-full max-h-72 rounded-lg bg-black object-contain" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={stopCamera} className="px-3 py-1.5 rounded-lg border border-slate-600 text-xs text-slate-200">
                  Cancel
                </button>
                <button type="button" onClick={() => void capturePhoto()} className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium">
                  Capture Page
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Side-by-Side Transcription Review */}
      {transcriptionData && activeAsset && submissionId && (
        <div className="p-4 rounded-xl bg-slate-900/80 border border-violet-500/40 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusBadge
                label={
                  confirmed
                    ? "Transcription Confirmed"
                    : transcriptionData.transcription.extraction_status === "success"
                    ? "Transcription Ready — Review & Confirm"
                    : "Partial Transcription — Review Uncertain Words"
                }
                variant={confirmed ? "success" : transcriptionData.transcription.extraction_status === "success" ? "info" : "warning"}
              />
            </div>
            <span className="text-[11px] text-slate-400">
              Model: {transcriptionData.meta.model} · {transcriptionData.meta.latency_ms} ms
            </span>
          </div>

          {transcriptionData.warnings.length > 0 && (
            <div className="p-2.5 rounded-lg bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200 space-y-1">
              {transcriptionData.warnings.map((w, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* LEFT: Original Image Preview with Zoom/Rotate/Page Nav */}
            <div className="space-y-2 p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-200">
                  Page {activePageIdx + 1} of {imageAssets.length}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                    aria-label="Zoom out"
                    className="p-1 rounded bg-slate-800 text-slate-200"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                    aria-label="Zoom in"
                    className="p-1 rounded bg-slate-800 text-slate-200"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void rotatePage(activeAsset.id)}
                    aria-label="Rotate preview"
                    className="p-1 rounded bg-slate-800 text-slate-200"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="overflow-auto max-h-80 rounded-lg bg-black/50 flex items-center justify-center p-2">
                <img
                  src={`/api/v1/submissions/${submissionId}/assets/${activeAsset.id}?inline=1`}
                  alt={`Handwritten page ${activePageIdx + 1}`}
                  className="max-w-full transition-transform"
                  style={{
                    transform: `scale(${zoom}) rotate(${rotations[activeAsset.id] || 0}deg)`,
                  }}
                />
              </div>

              {imageAssets.length > 1 && (
                <div className="flex justify-between text-xs pt-1">
                  <button
                    type="button"
                    disabled={activePageIdx === 0}
                    onClick={() => setActivePageIdx((i) => Math.max(0, i - 1))}
                    className="px-2.5 py-1 rounded bg-slate-800 disabled:opacity-40 text-slate-200"
                  >
                    Previous Page
                  </button>
                  <button
                    type="button"
                    disabled={activePageIdx >= imageAssets.length - 1}
                    onClick={() => setActivePageIdx((i) => Math.min(imageAssets.length - 1, i + 1))}
                    className="px-2.5 py-1 rounded bg-slate-800 disabled:opacity-40 text-slate-200"
                  >
                    Next Page
                  </button>
                </div>
              )}
            </div>

            {/* RIGHT: Editable Transcription + Uncertain Portions */}
            <div className="space-y-3">
              <div>
                <label htmlFor="transcribed-text-editor" className="block text-xs font-medium text-slate-200 mb-1">
                  Extracted Transcription (edit to correct any uncertain words before confirming)
                </label>
                <textarea
                  id="transcribed-text-editor"
                  rows={10}
                  value={editedText}
                  onChange={(e) => {
                    setEditedText(e.target.value);
                    setConfirmed(false);
                  }}
                  className="glass-input w-full px-3 py-2 rounded-xl text-xs leading-relaxed"
                />
              </div>

              {activePageData && (activePageData.uncertain_portions.length > 0 || activePageData.unreadable_sections.length > 0) && (
                <div className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-500/30 text-[11px] space-y-1">
                  <span className="font-semibold text-amber-200 block">Flagged for Review (Page {activePageIdx + 1}):</span>
                  {activePageData.uncertain_portions.length > 0 && (
                    <p className="text-amber-100">Uncertain: {activePageData.uncertain_portions.join(", ")}</p>
                  )}
                  {activePageData.unreadable_sections.length > 0 && (
                    <p className="text-rose-200">Unreadable: {activePageData.unreadable_sections.join(", ")}</p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!editedText.trim() || transcribing}
                  onClick={() => void handleConfirm(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-medium"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Confirm Transcription
                </button>
                <button
                  type="button"
                  disabled={!editedText.trim() || transcribing}
                  onClick={() => void handleConfirm(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-medium"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  Continue to Challenge Analysis
                </button>
                <button
                  type="button"
                  disabled={transcribing}
                  onClick={() => void runTranscription()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-600 text-slate-200 text-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Reprocess Image
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
