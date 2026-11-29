"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileDown,
  Lock,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type CollaboratorItem = {
  id: string;
  invitedEmail: string;
  permissionLevel: string;
  status: string;
};

type ChallengePrivacyRow = {
  id: string;
  title: string;
  status: string;
  visibility: string;
  organisationId?: string | null;
  updatedAt: string;
  collaborators: CollaboratorItem[];
  _count: { submissionAssets: number };
};

type ConsentItem = {
  id: string;
  purpose: string;
  status: string;
  noticeVersion: string;
  grantedAt: string;
  withdrawnAt?: string | null;
};

type ExportItem = {
  id: string;
  status: string;
  format: string;
  expiresAt?: string | null;
  createdAt: string;
};

const CONSENT_PURPOSES = [
  {
    id: "gemini_challenge_analysis",
    label: "AI Challenge Analysis",
    desc: "Sends challenge description text to Google Gemini to extract domain, skills, and SDGs.",
  },
  {
    id: "gemini_vision_ocr",
    label: "Handwritten Notes OCR",
    desc: "Sends uploaded handwritten page images to Google Gemini Vision for transcription.",
  },
  {
    id: "gemini_document_intelligence",
    label: "Document Intelligence",
    desc: "Sends extracted document excerpts or scanned PDF pages to Google Gemini for consolidation.",
  },
  {
    id: "gemini_audio_stt",
    label: "Voice Speech Transcription",
    desc: "Sends recorded or uploaded audio to Google Gemini for speech-to-text transcription.",
  },
  {
    id: "gemini_multilingual",
    label: "Multilingual Translation",
    desc: "Sends non-English challenge text to Google Gemini for canonicalization and display translation.",
  },
] as const;

export default function PrivacySharingPage() {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [userOrg, setUserOrg] = useState<string | null>(null);
  const [challenges, setChallenges] = useState<ChallengePrivacyRow[]>([]);
  const [consents, setConsents] = useState<ConsentItem[]>([]);
  const [exportsList, setExportsList] = useState<ExportItem[]>([]);

  const [inviteProblemId, setInviteProblemId] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteLevel, setInviteLevel] = useState<"view" | "comment" | "edit">("view");
  const [exporting, setExporting] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.get<{
        user?: { organisationId?: string | null } | null;
        challenges: ChallengePrivacyRow[];
        consents: ConsentItem[];
        exports: ExportItem[];
      }>("/privacy/overview");
      setUserOrg(res.data.user?.organisationId || null);
      setChallenges(res.data.challenges || []);
      setConsents(res.data.consents || []);
      setExportsList(res.data.exports || []);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not load privacy settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadOverview();
    }, 0);
    return () => clearTimeout(t);
  }, [loadOverview]);

  const handleVisibilityChange = async (problemId: string, visibility: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await apiClient.patch(`/problems/${problemId}`, { visibility });
      setChallenges((prev) => prev.map((c) => (c.id === problemId ? { ...c, visibility } : c)));
      setNoticeMsg(`Updated visibility to "${visibility.replaceAll("_", " ")}".`);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not update visibility.");
    }
  };

  const handleInvite = async (problemId: string) => {
    if (!inviteEmail.trim()) return;
    setErrorMsg(null);
    try {
      await apiClient.post(`/problems/${problemId}/collaborators`, {
        email: inviteEmail.trim(),
        permissionLevel: inviteLevel,
      });
      setInviteEmail("");
      setInviteProblemId(null);
      setNoticeMsg("Collaborator invitation recorded.");
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not invite collaborator.");
    }
  };

  const handleRevoke = async (problemId: string, collabId: string) => {
    setErrorMsg(null);
    try {
      await apiClient.delete(`/problems/${problemId}/collaborators/${collabId}`);
      setNoticeMsg("Collaborator access revoked immediately.");
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not revoke collaborator.");
    }
  };

  const handleConsentToggle = async (purpose: string, nextStatus: "granted" | "withdrawn") => {
    setErrorMsg(null);
    try {
      await apiClient.post("/privacy/consents", { purpose, status: nextStatus });
      setNoticeMsg(`Consent for ${purpose.replaceAll("_", " ")} ${nextStatus}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not update consent.");
    }
  };

  const handleGenerateExport = async () => {
    setExporting(true);
    setErrorMsg(null);
    try {
      await apiClient.post("/privacy/exports", {});
      setNoticeMsg("Personal data export generated (available for 24 hours).");
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not generate data export.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-10">
      <div>
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Shield className="w-5 h-5 text-violet-300" />
          Privacy, Access Control &amp; Data Ownership
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Manage submission visibility, collaborator permissions, external AI processing consents, and personal data
          exports. Drafts remain private by default.
        </p>
      </div>

      {noticeMsg && (
        <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">{errorMsg}</div>
      )}

      {/* Organisation Scope */}
      <GlassCard className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-200">
          <Lock className="w-4 h-4 text-indigo-300" />
          <span>
            <strong>Organisation Scope:</strong> {userOrg || "Individual Account (no organisation tenant assigned)"}
          </span>
        </div>
        <StatusBadge label="Private-by-Default Enforced" variant="success" />
      </GlassCard>

      {/* Submission Visibility & Collaborators */}
      <GlassCard className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-violet-300" />
            Submission Visibility &amp; Collaborators
          </h2>
        </div>
        <p className="text-xs text-slate-400">
          Public challenges expose title, summary, and research metadata to visitors, while raw uploaded attachments and
          your email remain restricted to you, authorised collaborators, or organisation members.
        </p>

        {loading ? (
          <div className="text-xs text-slate-400 py-4">Loading challenges...</div>
        ) : challenges.length === 0 ? (
          <div className="text-xs text-slate-400 py-4">No challenges or drafts found.</div>
        ) : (
          <div className="space-y-3">
            {challenges.map((c) => (
              <div key={c.id} className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{c.title}</div>
                    <div className="text-[11px] text-slate-400">
                      Status: {c.status} · {c._count.submissionAssets} attachment(s) · Updated{" "}
                      {new Date(c.updatedAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Visibility for ${c.title}`}
                      value={c.visibility}
                      disabled={c.status === "draft"}
                      onChange={(e) => void handleVisibilityChange(c.id, e.target.value)}
                      className="glass-input px-2.5 py-1.5 rounded-lg text-xs disabled:opacity-50"
                    >
                      <option value="private">Private (Owner only)</option>
                      <option value="organisation_only">Organisation-only</option>
                      <option value="restricted_collaboration">Restricted Collaboration</option>
                      <option value="public">Public Discovery</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setInviteProblemId(inviteProblemId === c.id ? null : c.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] inline-flex items-center gap-1"
                    >
                      <UserPlus className="w-3 h-3" /> Share
                    </button>
                  </div>
                </div>

                {inviteProblemId === c.id && (
                  <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-700 flex flex-wrap items-center gap-2">
                    <input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="Collaborator email..."
                      className="glass-input px-2.5 py-1 rounded text-xs flex-1 min-w-[180px]"
                    />
                    <select
                      value={inviteLevel}
                      onChange={(e) => setInviteLevel(e.target.value as "view" | "comment" | "edit")}
                      className="glass-input px-2 py-1 rounded text-xs"
                    >
                      <option value="view">View only</option>
                      <option value="comment">Comment</option>
                      <option value="edit">Edit content</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleInvite(c.id)}
                      className="px-3 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white text-xs"
                    >
                      Invite
                    </button>
                  </div>
                )}

                {c.collaborators.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {c.collaborators.map((col) => (
                      <span
                        key={col.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                      >
                        {col.invitedEmail} ({col.permissionLevel} · {col.status})
                        <button
                          type="button"
                          onClick={() => void handleRevoke(c.id, col.id)}
                          aria-label={`Revoke ${col.invitedEmail}`}
                          className="text-rose-300 hover:text-rose-200"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {/* External AI Processing Consent */}
      <GlassCard className="p-5 space-y-3">
        <h2 className="text-sm font-semibold text-white">External AI Processing &amp; Consent (Google Gemini)</h2>
        <p className="text-xs text-slate-400">
          Optional AI features send only the relevant challenge text, images, document excerpts, or audio to the Google
          Gemini Developer API. Withdrawing consent stops future optional external AI calls; it does not retroactively
          delete data already transmitted to the external provider.
        </p>
        <div className="space-y-2">
          {CONSENT_PURPOSES.map((p) => {
            const rec = consents.find((c) => c.purpose === p.id);
            const isWithdrawn = rec?.status === "withdrawn";
            return (
              <div
                key={p.id}
                className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-medium text-white">{p.label}</div>
                  <div className="text-[11px] text-slate-400">{p.desc}</div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    label={rec ? `${rec.status} (${rec.noticeVersion})` : "not recorded"}
                    variant={isWithdrawn ? "warning" : rec ? "success" : "neutral"}
                  />
                  <button
                    type="button"
                    onClick={() => void handleConsentToggle(p.id, isWithdrawn ? "granted" : "withdrawn")}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                  >
                    {isWithdrawn ? "Grant Consent" : "Withdraw"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </GlassCard>

      {/* Data Export */}
      <GlassCard className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">Personal Data Export (JSON)</h2>
            <p className="text-xs text-slate-400">
              Export your challenges, drafts, revisions, attachment metadata, guided sessions, and consent history.
              Download links expire after 24 hours.
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleGenerateExport()}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <FileDown className="w-3.5 h-3.5" />
            {exporting ? "Generating..." : "Request Data Export"}
          </button>
        </div>

        {exportsList.length > 0 && (
          <ul className="space-y-1.5 text-xs">
            {exportsList.map((ex) => (
              <li
                key={ex.id}
                className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800"
              >
                <span className="text-slate-300">
                  JSON Export · {new Date(ex.createdAt).toLocaleString()}
                  {ex.expiresAt ? ` · Expires ${new Date(ex.expiresAt).toLocaleString()}` : ""}
                </span>
                <a
                  href={`/api/v1/privacy/exports/${ex.id}`}
                  className="text-violet-300 hover:underline inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </a>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>
    </div>
  );
}
