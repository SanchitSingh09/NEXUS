"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  Presentation,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Table as TableIcon,
  Trash2,
  Upload,
} from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { StatusBadge } from "@/components/ui/GlassPrimitives";
import type { SubmissionAssetSummary } from "./MultimodalInputFoundation";
import type { InputMethod } from "@/lib/submissions/types";

type ExtractedTable = {
  table_id: string;
  asset_id: string;
  filename: string;
  source_ref: string;
  headers: string[];
  rows: string[][];
  row_count: number;
  truncated: boolean;
  note?: string | null;
};

type ExtractedSection = {
  section_id: string;
  asset_id: string;
  filename: string;
  location_label: string;
  page_or_slide?: number | null;
  heading?: string | null;
  text: string;
  extraction_method: string;
  confidence: "high" | "medium" | "low";
  is_scanned: boolean;
  warnings: string[];
};

type ProcessedDoc = {
  asset_id: string;
  filename: string;
  file_type: string;
  status: string;
  page_or_slide_count: number;
  scanned_pages: number[];
  tables_count: number;
  embedded_images_count: number;
  warnings: string[];
  error_code?: string | null;
  error_message?: string | null;
  sections: ExtractedSection[];
  tables: ExtractedTable[];
};

type SourcedEvidence = {
  statement: string;
  source_asset_id: string;
  source_filename: string;
  source_location: string;
  kind: "fact" | "interpretation" | "recommendation";
};

type DocumentChallengeExtraction = {
  central_societal_problem: string;
  context: string;
  affected_stakeholders: string[];
  underlying_causes: string[];
  existing_limitations: string[];
  consequences: string[];
  existing_efforts: string[];
  desired_outcome: string;
  evidence_items: SourcedEvidence[];
  contradictions: Array<{ topic: string; source_a: string; source_b: string; detail: string }>;
  unrelated_documents_detected: boolean;
  unrelated_reasons: string[];
  document_topics: Array<{
    asset_id: string;
    filename: string;
    subject: string;
    relevant_to_primary_challenge: boolean;
    relevance_note: string;
  }>;
  consolidated_challenge_description: string;
  uncertainty_notes: string[];
};

type DocumentEvidenceReference = {
  claim: string;
  source_asset_id: string;
  source_filename: string;
  section_or_page: string;
  supporting_quote_or_summary: string;
};

type DocumentAcademicClassification = {
  document_type: string;
  central_research_problem: string;
  primary_research_question: string;
  principal_contribution: string;
  primary_domain: string;
  primary_domain_label: string;
  secondary_domains: string[];
  secondary_domain_labels: string[];
  research_areas: string[];
  subdomains: string[];
  research_topics: string[];
  research_methods: string[];
  evidence_references: DocumentEvidenceReference[];
  classification_explanations: Record<string, string>;
  uncertainty_state: string;
  uncertainty_reasons: string[];
  taxonomy_gap_notes: string;
  extraction_completeness: string;
  taxonomy_version: string;
  analysis_version: string;
  content_fingerprint: string;
};

type ProcessDocumentsResponse = {
  submission_id: string;
  extraction_version: string;
  documents: ProcessedDoc[];
  summary_stats: {
    documents_processed: number;
    pages_or_slides_processed: number;
    tables_extracted: number;
    scanned_pages_detected: number;
    successful_documents: number;
    partial_documents: number;
    failed_documents: number;
    warnings: string[];
  };
  extraction: DocumentChallengeExtraction | null;
  academic_classification?: DocumentAcademicClassification | null;
  meta: {
    model?: string;
    tokens_in?: number;
    tokens_out?: number;
    latency_ms?: number;
    cache_hit?: boolean;
    quota_exhausted?: boolean;
    ai_pending_reason?: string | null;
  };
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function docIcon(mime: string, ext: string) {
  if (ext === "xlsx" || mime.includes("spreadsheet")) return FileSpreadsheet;
  if (ext === "pptx" || mime.includes("presentation")) return Presentation;
  return FileText;
}

export function DocumentUploadWorkspace({
  submissionId,
  assets,
  onAssetsChange,
  ensureDraftSubmission,
  onConfirmTranscription,
}: {
  submissionId: string | null;
  assets: SubmissionAssetSummary[];
  onAssetsChange: React.Dispatch<React.SetStateAction<SubmissionAssetSummary[]>>;
  ensureDraftSubmission: (method: InputMethod) => Promise<string>;
  onConfirmTranscription?: (confirmedText: string, runAiAnalysis: boolean) => void;
}) {
  const docAssets = useMemo(() => assets.filter((a) => a.inputCategory === "document"), [assets]);

  const [uploading, setUploading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const [result, setResult] = useState<ProcessDocumentsResponse | null>(null);
  const [previewAssetId, setPreviewAssetId] = useState<string | null>(null);
  const [activeSectionIdx, setActiveSectionIdx] = useState(0);
  const [activeTableIdx, setActiveTableIdx] = useState(0);
  const [pdfFitWidth, setPdfFitWidth] = useState(true);

  const [editableDescription, setEditableDescription] = useState("");
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  const [confirmedBanner, setConfirmedBanner] = useState(false);

  const [academicCls, setAcademicCls] = useState<DocumentAcademicClassification | null>(null);
  const [isEditingAcademic, setIsEditingAcademic] = useState(false);
  const [academicConfirmed, setAcademicConfirmed] = useState(false);

  const uploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(true);
    setErrorMsg(null);
    // Reset stale classification state when new files are added
    setAcademicCls(null);
    setAcademicConfirmed(false);

    try {
      const sid = submissionId || (await ensureDraftSubmission("document"));
      for (const file of list) {
        const form = new FormData();
        form.append("file", file);
        form.append("inputCategory", "document");
        const res = await apiClient.post<SubmissionAssetSummary>(`/submissions/${sid}/assets`, form);
        onAssetsChange((prev) => {
          if (prev.some((a) => a.id === res.data.id)) return prev;
          return [...prev, res.data];
        });
        if (!previewAssetId) setPreviewAssetId(res.data.id);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Document upload failed. Check that the file is a valid PDF, DOCX, PPTX, XLSX, TXT, or MD under 15 MB."
      );
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.length) {
      void uploadFiles(e.dataTransfer.files);
    }
  };

  const handleReorder = async (index: number, direction: -1 | 1) => {
    if (!submissionId) return;
    const target = index + direction;
    if (target < 0 || target >= docAssets.length) return;
    const nextDocs = [...docAssets];
    const [moved] = nextDocs.splice(index, 1);
    nextDocs.splice(target, 0, moved);

    const otherAssets = assets.filter((a) => a.inputCategory !== "document");
    onAssetsChange([...otherAssets, ...nextDocs]);

    try {
      await apiClient.patch(`/submissions/${submissionId}/assets/reorder`, {
        orderedAssetIds: nextDocs.map((d) => d.id),
      });
    } catch {
      // non-fatal UI reorder
    }
  };

  const handleRemove = async (assetId: string) => {
    if (!submissionId) return;
    try {
      await apiClient.delete(`/submissions/${submissionId}/assets/${assetId}`);
      onAssetsChange((prev) => prev.filter((a) => a.id !== assetId));
      if (previewAssetId === assetId) setPreviewAssetId(null);
      setConfirmRemoveId(null);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not remove document.");
    }
  };

  const runProcessing = async (opts?: { forceReprocess?: boolean; allowUnrelatedCombine?: boolean; assetIds?: string[] }) => {
    if (!submissionId || docAssets.length === 0) return;
    setProcessing(true);
    setErrorMsg(null);
    setConfirmedBanner(false);
    setAcademicCls(null);
    setAcademicConfirmed(false);
    setIsEditingAcademic(false);

    try {
      const res = await apiClient.post<ProcessDocumentsResponse>(`/submissions/${submissionId}/process-documents`, {
        forceReprocess: opts?.forceReprocess ?? false,
        allowUnrelatedCombine: opts?.allowUnrelatedCombine ?? false,
        assetIds: opts?.assetIds,
      });
      setResult(res.data);
      setAcademicCls(res.data.academic_classification ?? null);

      const consolidated =
        res.data.extraction?.consolidated_challenge_description?.trim() ||
        res.data.documents
          .flatMap((d) => d.sections.map((s) => s.text))
          .filter(Boolean)
          .join("\n\n");
      setEditableDescription(consolidated);

      if (res.data.documents.length > 0 && !previewAssetId) {
        setPreviewAssetId(res.data.documents[0].asset_id);
      }
      setActiveSectionIdx(0);
      setActiveTableIdx(0);

      // Refresh asset statuses in local state
      onAssetsChange((prev) =>
        prev.map((a) => {
          const d = res.data.documents.find((x) => x.asset_id === a.id);
          if (!d) return a;
          const nextStatus = d.status === "success" || d.status === "partial" ? "awaiting_user_review" : "failed";
          return {
            ...a,
            processingStatus: nextStatus,
            processingError: d.error_message || null,
          };
        })
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Document processing failed. Your uploaded documents are preserved — you can retry."
      );
    } finally {
      setProcessing(false);
    }
  };

  const activePreviewAsset = docAssets.find((a) => a.id === previewAssetId) || docAssets[0] || null;
  const activeProcessedDoc = result?.documents.find((d) => d.asset_id === activePreviewAsset?.id) || null;

  return (
    <div className="space-y-4">
      {/* Header & Supporting Description */}
      <div className="p-3.5 rounded-xl bg-slate-950/70 border border-indigo-500/30 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-violet-300" aria-hidden="true" />
            <span className="text-xs font-semibold text-white">Upload Documents</span>
            <StatusBadge label="PDF · DOCX · PPTX · XLSX · TXT · MD" variant="info" />
          </div>
          <span className="text-[11px] text-slate-400">Up to 5 documents · 15 MB each · 50 MB total</span>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          Have you documented a societal problem in a report, research paper, proposal, survey, or other document?
          Upload it and let NEXUS Match extract the relevant information and help you create a structured challenge.
        </p>
        <div className="flex items-start gap-2 text-[11px] text-slate-400 bg-slate-900/70 rounded-lg px-2.5 py-1.5 border border-slate-800">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Privacy Notice: Text and tables are extracted locally first. Only relevant excerpts or scanned pages are
            processed by Google Gemini when AI analysis is requested. Macros and external links are never executed.
          </span>
        </div>
      </div>

      {/* Drag & Drop + Browse */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`p-5 rounded-xl border-2 border-dashed transition-colors text-center space-y-2.5 ${
          dragActive
            ? "border-violet-400 bg-violet-950/25"
            : "border-indigo-500/40 bg-slate-950/50 hover:border-indigo-400/70"
        }`}
      >
        <Upload className="w-6 h-6 text-violet-300 mx-auto" aria-hidden="true" />
        <div className="text-xs text-slate-200 font-medium">
          Drag & drop documents here, or browse to select multiple files
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            {uploading ? "Uploading..." : "Browse Files"}
            <input
              type="file"
              multiple
              accept=".pdf,.docx,.pptx,.xlsx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,text/markdown"
              disabled={uploading}
              onChange={(e) => {
                if (e.target.files) void uploadFiles(e.target.files);
                e.target.value = "";
              }}
              className="sr-only"
            />
          </label>
          {docAssets.length > 0 && (
            <button
              type="button"
              disabled={processing || uploading}
              onClick={() => void runProcessing({ forceReprocess: false })}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold"
            >
              {processing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {processing ? "Extracting & Analysing..." : "Extract & Analyse Documents"}
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 text-xs text-rose-200 bg-rose-950/60 border border-rose-500/40 rounded-xl px-3 py-2.5"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Uploaded Document List */}
      {docAssets.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-300">Uploaded Documents ({docAssets.length})</div>
          <ul className="space-y-1.5">
            {docAssets.map((a, idx) => {
              const Icon = docIcon(a.mimeType, a.extension);
              const proc = result?.documents.find((d) => d.asset_id === a.id);
              const isSelected = activePreviewAsset?.id === a.id;
              return (
                <li
                  key={a.id}
                  className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs ${
                    isSelected
                      ? "bg-indigo-950/40 border-indigo-400/70"
                      : "bg-slate-950/70 border-slate-800"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 text-violet-300 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="font-medium text-white truncate block">{a.originalFilename}</span>
                      <span className="text-[11px] text-slate-400">
                        {a.extension.toUpperCase()} · {formatBytes(a.sizeBytes)} · Upload: {a.uploadStatus}
                        {proc ? ` · ${proc.page_or_slide_count} ${proc.file_type === "pptx" ? "slides" : proc.file_type === "xlsx" ? "sheets" : "pages"}` : ""}
                      </span>
                      {a.processingError && (
                        <span className="text-[11px] text-rose-300 block">{a.processingError}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge
                      label={proc ? `Extracted: ${proc.status}` : a.processingStatus}
                      variant={
                        a.processingStatus === "failed" || proc?.status === "failed" || proc?.status === "corrupted" || proc?.status === "encrypted"
                          ? "danger"
                          : proc?.status === "success"
                            ? "success"
                            : "info"
                      }
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewAssetId(a.id);
                        setActiveSectionIdx(0);
                        setActiveTableIdx(0);
                      }}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
                      aria-label={`Preview ${a.originalFilename}`}
                    >
                      <Eye className="w-3 h-3" /> Preview
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => void runProcessing({ forceReprocess: true, assetIds: [a.id] })}
                      className="p-1 text-slate-300 hover:text-white disabled:opacity-40"
                      title="Reprocess Document"
                      aria-label={`Reprocess ${a.originalFilename}`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void handleReorder(idx, -1)}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                      aria-label={`Move ${a.originalFilename} up`}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === docAssets.length - 1}
                      onClick={() => void handleReorder(idx, 1)}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                      aria-label={`Move ${a.originalFilename} down`}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    {submissionId && (
                      <a
                        href={`/api/v1/submissions/${submissionId}/assets/${a.id}?download=1`}
                        className="p-1 text-slate-300 hover:text-white"
                        aria-label={`Download ${a.originalFilename}`}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {confirmRemoveId === a.id ? (
                      <button
                        type="button"
                        onClick={() => void handleRemove(a.id)}
                        className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px]"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(a.id)}
                        className="p-1 text-slate-400 hover:text-rose-300"
                        aria-label={`Remove ${a.originalFilename}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Extraction Summary & Alerts */}
      {result && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-slate-400 text-[11px]">Documents</div>
              <div className="text-white font-semibold">
                {result.summary_stats.successful_documents}/{result.summary_stats.documents_processed} OK
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-slate-400 text-[11px]">Pages / Slides / Sheets</div>
              <div className="text-white font-semibold">{result.summary_stats.pages_or_slides_processed}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-slate-400 text-[11px]">Tables Extracted</div>
              <div className="text-white font-semibold">{result.summary_stats.tables_extracted}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-slate-400 text-[11px]">Scanned Pages</div>
              <div className="text-white font-semibold">{result.summary_stats.scanned_pages_detected}</div>
            </div>
          </div>

          {result.meta?.ai_pending_reason && (
            <div className="flex items-start justify-between gap-2 text-xs text-amber-200 bg-amber-950/50 border border-amber-500/40 rounded-xl px-3 py-2.5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{result.meta.ai_pending_reason}</span>
              </div>
              <button
                type="button"
                disabled={processing}
                onClick={() => void runProcessing({ forceReprocess: true })}
                className="px-2.5 py-1 rounded bg-amber-600/80 hover:bg-amber-600 text-white text-[11px] shrink-0"
              >
                Retry AI
              </button>
            </div>
          )}

          {result.extraction?.unrelated_documents_detected && (
            <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/50 text-xs text-amber-100 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-amber-300">
                <AlertTriangle className="w-4 h-4" />
                Unrelated Documents Detected
              </div>
              <p className="text-amber-200/90">
                These documents appear to cover distinct topics:{" "}
                {result.extraction.unrelated_reasons.join(" ") || "Please confirm if they belong to the same challenge."}
              </p>
              <button
                type="button"
                onClick={() => void runProcessing({ forceReprocess: true, allowUnrelatedCombine: true })}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-medium"
              >
                Confirm & Combine Into One Challenge
              </button>
            </div>
          )}

          {result.extraction && result.extraction.contradictions.length > 0 && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-100 space-y-1.5">
              <div className="font-semibold text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> Conflicting Information Detected
              </div>
              {result.extraction.contradictions.map((c, i) => (
                <div key={i} className="text-[11px] text-rose-200">
                  <strong>{c.topic}:</strong> {c.source_a} vs {c.source_b} — {c.detail}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Split Review Workspace: Left = Document Preview / Reader, Right = Consolidated Challenge */}
      {(activePreviewAsset || result) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Source Preview & Reader Panel */}
          {activePreviewAsset && (
            <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white truncate">
                  Source Preview: {activePreviewAsset.originalFilename}
                </span>
                {activePreviewAsset.mimeType === "application/pdf" && (
                  <button
                    type="button"
                    onClick={() => setPdfFitWidth((v) => !v)}
                    className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 hover:text-white"
                  >
                    {pdfFitWidth ? "Fixed Height" : "Fit Width"}
                  </button>
                )}
              </div>

              {activePreviewAsset.mimeType === "application/pdf" && submissionId && (
                <iframe
                  src={`/api/v1/submissions/${submissionId}/assets/${activePreviewAsset.id}?inline=1`}
                  title={`PDF preview of ${activePreviewAsset.originalFilename}`}
                  className={`w-full rounded-lg border border-slate-800 bg-slate-900 ${
                    pdfFitWidth ? "h-80" : "h-64"
                  }`}
                />
              )}

              {activeProcessedDoc && activeProcessedDoc.sections.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span>
                      Section {activeSectionIdx + 1} of {activeProcessedDoc.sections.length} (
                      {activeProcessedDoc.sections[activeSectionIdx]?.location_label})
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={activeSectionIdx === 0}
                        onClick={() => setActiveSectionIdx((i) => Math.max(0, i - 1))}
                        className="px-2 py-0.5 rounded bg-slate-800 disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={activeSectionIdx >= activeProcessedDoc.sections.length - 1}
                        onClick={() =>
                          setActiveSectionIdx((i) => Math.min(activeProcessedDoc.sections.length - 1, i + 1))
                        }
                        className="px-2 py-0.5 rounded bg-slate-800 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 text-xs text-slate-200 max-h-56 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                    {activeProcessedDoc.sections[activeSectionIdx]?.heading && (
                      <div className="font-semibold text-violet-300 mb-1">
                        {activeProcessedDoc.sections[activeSectionIdx].heading}
                      </div>
                    )}
                    {activeProcessedDoc.sections[activeSectionIdx]?.text || "(No text on this section)"}
                  </div>
                </div>
              )}

              {activeProcessedDoc && activeProcessedDoc.tables.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <TableIcon className="w-3.5 h-3.5 text-violet-300" />
                      {activeProcessedDoc.tables[activeTableIdx]?.source_ref}
                    </span>
                    {activeProcessedDoc.tables.length > 1 && (
                      <div className="flex gap-1">
                        {activeProcessedDoc.tables.map((t, ti) => (
                          <button
                            key={t.table_id}
                            type="button"
                            onClick={() => setActiveTableIdx(ti)}
                            className={`px-2 py-0.5 rounded ${
                              ti === activeTableIdx ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            T{ti + 1}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-800 max-h-48">
                    <table className="w-full text-[11px] text-left text-slate-200">
                      <thead className="bg-slate-900 text-slate-300">
                        <tr>
                          {activeProcessedDoc.tables[activeTableIdx]?.headers.map((h, hi) => (
                            <th key={hi} className="px-2 py-1.5 border-b border-slate-800 font-medium">
                              {h || `Col ${hi + 1}`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {activeProcessedDoc.tables[activeTableIdx]?.rows.slice(0, 12).map((row, ri) => (
                          <tr key={ri} className="border-b border-slate-800/60">
                            {row.map((cell, ci) => (
                              <td key={ci} className="px-2 py-1">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Consolidated Challenge & Intelligence Review */}
          {result && (
            <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">Proposed Societal Challenge</span>
                <button
                  type="button"
                  onClick={() => setIsEditingDesc((v) => !v)}
                  className="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  {isEditingDesc ? "Done Editing" : "Edit Description"}
                </button>
              </div>

              {isEditingDesc ? (
                <textarea
                  value={editableDescription}
                  onChange={(e) => setEditableDescription(e.target.value)}
                  rows={8}
                  aria-label="Editable consolidated challenge description"
                  className="w-full rounded-lg bg-slate-900 border border-indigo-500/50 p-2.5 text-xs text-slate-100 focus:outline-none focus:ring-1 focus:ring-violet-400"
                />
              ) : (
                <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap max-h-52 overflow-y-auto leading-relaxed">
                  {editableDescription || "No consolidated description generated yet."}
                </div>
              )}

              {result.extraction && (
                <div className="space-y-2 text-[11px] text-slate-300 max-h-52 overflow-y-auto pr-1">
                  {result.extraction.central_societal_problem && (
                    <div>
                      <span className="text-violet-300 font-semibold">Central Problem: </span>
                      {result.extraction.central_societal_problem}
                    </div>
                  )}
                  {result.extraction.affected_stakeholders.length > 0 && (
                    <div>
                      <span className="text-violet-300 font-semibold">Stakeholders: </span>
                      {result.extraction.affected_stakeholders.join(", ")}
                    </div>
                  )}
                  {result.extraction.evidence_items.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-violet-300 font-semibold">Sourced Evidence:</div>
                      {result.extraction.evidence_items.slice(0, 6).map((ev, i) => (
                        <div key={i} className="p-1.5 rounded bg-slate-900/70 border border-slate-800">
                          <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-indigo-900/60 text-indigo-200 mr-1.5">
                            {ev.kind}
                          </span>
                          <span>{ev.statement}</span>
                          <span className="block text-[10px] text-slate-400 mt-0.5">
                            Source: {ev.source_filename} ({ev.source_location})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={!editableDescription.trim()}
                  onClick={() => {
                    setConfirmedBanner(true);
                    onConfirmTranscription?.(editableDescription, false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  Use Extracted Information
                </button>
                <button
                  type="button"
                  disabled={!editableDescription.trim()}
                  onClick={() => {
                    setConfirmedBanner(true);
                    onConfirmTranscription?.(editableDescription, true);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Continue to AI Analysis
                </button>
              </div>
              {confirmedBanner && (
                <div className="text-[11px] text-emerald-300">
                  Confirmed text applied to your challenge description below.
                </div>
              )}

              {academicCls && (
                <div className="mt-3 pt-3 border-t border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white">Document Academic Classification</span>
                      <StatusBadge
                        label={academicCls.document_type.replace(/_/g, " ")}
                        variant="info"
                      />
                      <StatusBadge
                        label={academicCls.uncertainty_state.replace(/_/g, " ")}
                        variant={academicCls.uncertainty_state === "established" ? "success" : "warning"}
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsEditingAcademic((v) => !v)}
                        className="text-[11px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                      >
                        {isEditingAcademic ? "Done" : "Edit"}
                      </button>
                      <button
                        type="button"
                        onClick={() => runProcessing({ forceReprocess: true })}
                        className="text-[11px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" /> Reanalyse
                      </button>
                    </div>
                  </div>

                  <p className="text-[10px] text-slate-400">
                    Describes the uploaded document&apos;s own research discipline (kept separate from your challenge classification).
                  </p>

                  {isEditingAcademic ? (
                    <div className="space-y-2 text-xs">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-slate-300">Primary Discipline / Domain</span>
                        <input
                          type="text"
                          value={academicCls.primary_domain_label}
                          onChange={(e) =>
                            setAcademicCls((prev) =>
                              prev ? { ...prev, primary_domain_label: e.target.value } : prev
                            )
                          }
                          className="w-full rounded bg-slate-900 border border-indigo-500/40 px-2 py-1 text-xs text-slate-100"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] text-slate-300">Research Areas (comma-separated)</span>
                        <input
                          type="text"
                          value={academicCls.research_areas.join(", ")}
                          onChange={(e) =>
                            setAcademicCls((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    research_areas: e.target.value
                                      .split(",")
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                  }
                                : prev
                            )
                          }
                          className="w-full rounded bg-slate-900 border border-indigo-500/40 px-2 py-1 text-xs text-slate-100"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="space-y-1.5 text-[11px] text-slate-300">
                      <div>
                        <span className="text-violet-300 font-semibold">Primary Discipline: </span>
                        <span className="text-white font-medium">{academicCls.primary_domain_label || "Unmapped"}</span>
                        {academicCls.secondary_domain_labels.length > 0 && (
                          <span className="text-slate-400">
                            {" "}
                            · Secondary: {academicCls.secondary_domain_labels.join(", ")}
                          </span>
                        )}
                      </div>
                      {academicCls.central_research_problem && (
                        <div>
                          <span className="text-violet-300 font-semibold">Central Research Subject: </span>
                          {academicCls.central_research_problem}
                        </div>
                      )}
                      {academicCls.principal_contribution && (
                        <div>
                          <span className="text-violet-300 font-semibold">Contribution: </span>
                          {academicCls.principal_contribution}
                        </div>
                      )}
                      {academicCls.subdomains.length > 0 && (
                        <div>
                          <span className="text-violet-300 font-semibold">Subdomains: </span>
                          {academicCls.subdomains.join(" · ")}
                        </div>
                      )}
                      {academicCls.research_areas.length > 0 && (
                        <div>
                          <span className="text-violet-300 font-semibold">Research Areas: </span>
                          {academicCls.research_areas.join(", ")}
                        </div>
                      )}
                      {academicCls.research_methods.length > 0 && (
                        <div>
                          <span className="text-violet-300 font-semibold">Methods: </span>
                          {academicCls.research_methods.join(", ")}
                        </div>
                      )}
                      {academicCls.uncertainty_reasons.length > 0 && (
                        <div className="p-2 rounded bg-amber-950/30 border border-amber-500/30 text-amber-200 text-[10px]">
                          {academicCls.uncertainty_reasons.join(" ")}
                        </div>
                      )}
                      {academicCls.evidence_references.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-violet-300 font-semibold">Classification Evidence:</div>
                          {academicCls.evidence_references.slice(0, 3).map((ev, idx) => (
                            <div key={idx} className="p-1.5 rounded bg-slate-900/70 border border-slate-800 text-[10px]">
                              <span className="text-slate-100">{ev.claim}</span>
                              <span className="block text-slate-400 mt-0.5">
                                {ev.source_filename} ({ev.section_or_page}) — {ev.supporting_quote_or_summary}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAcademicConfirmed(true)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-medium inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      {academicConfirmed ? "Document Classification Confirmed" : "Accept Document Classification"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
