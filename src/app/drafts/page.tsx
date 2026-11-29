"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Copy,
  Edit3,
  FilePlus2,
  FolderOpen,
  Paperclip,
  Search,
  Trash2,
} from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type DraftListItem = {
  id: string;
  title: string;
  description: string;
  inputMethod: string;
  processingStatus: string;
  draftVersion: number;
  workflowStage: string;
  createdAt: string;
  updatedAt: string;
  retentionExpiresAt?: string | null;
  _count: { submissionAssets: number; draftRevisions: number };
};

const FILTERS = [
  { id: "all", label: "All Drafts" },
  { id: "recent", label: "Recently Modified" },
  { id: "needs_review", label: "Needs Review" },
  { id: "interrupted", label: "Processing Interrupted" },
  { id: "ready", label: "Ready for Submission" },
] as const;

export default function MyDraftsPage() {
  const router = useRouter();
  const [drafts, setDrafts] = useState<DraftListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [sort, setSort] = useState<string>("updated");
  const [search, setSearch] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");

  const loadDrafts = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        status: "draft",
        filter,
        sort,
      });
      if (search.trim()) params.set("q", search.trim());
      const res = await apiClient.get<DraftListItem[]>(`/submissions?${params.toString()}`);
      setDrafts(res.data || []);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not load your drafts.");
    } finally {
      setLoading(false);
    }
  }, [filter, sort, search]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadDrafts();
    }, 200);
    return () => clearTimeout(t);
  }, [loadDrafts]);

  const handleRename = async (id: string) => {
    if (!renameText.trim()) return;
    try {
      await apiClient.patch(`/submissions/${id}`, {
        title: renameText.trim(),
        createRevision: true,
        operationType: "manual_edit",
      });
      setRenamingId(null);
      await loadDrafts();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not rename draft.");
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      await apiClient.post(`/submissions/${id}/duplicate`, {});
      await loadDrafts();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not duplicate draft.");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/submissions/${id}`);
      setDrafts((prev) => prev.filter((d) => d.id !== id));
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Could not delete draft.");
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">My Drafts</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Unfinished societal challenges are automatically saved here (retained for 90 days unless submitted or deleted).
          </p>
        </div>
        <Link
          href="/problems/new"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-semibold"
        >
          <FilePlus2 className="w-4 h-4" /> Start New Challenge
        </Link>
      </div>

      {/* Filters, Search & Sort */}
      <GlassCard className="p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                filter === f.id
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-900/80 text-slate-300 hover:bg-slate-800 border border-slate-800"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search drafts by title or description..."
              className="glass-input w-full pl-8 pr-3 py-2 rounded-lg text-xs"
            />
          </div>
          <select
            aria-label="Sort drafts"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="glass-input px-3 py-2 rounded-lg text-xs sm:w-48"
          >
            <option value="updated">Sort: Last Modified</option>
            <option value="created">Sort: Creation Date</option>
            <option value="title">Sort: Title (A-Z)</option>
          </select>
        </div>
      </GlassCard>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <GlassCard className="p-8 text-center text-xs text-slate-400">Loading saved drafts...</GlassCard>
      ) : drafts.length === 0 ? (
        <GlassCard className="p-10 text-center space-y-3">
          <FolderOpen className="w-8 h-8 text-violet-300 mx-auto" />
          <div className="text-sm font-semibold text-white">No drafts found</div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Unfinished challenge submissions will automatically appear here so you can continue anytime across devices.
          </p>
          <Link
            href="/problems/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
          >
            <FilePlus2 className="w-4 h-4" /> Start New Challenge
          </Link>
        </GlassCard>
      ) : (
        <div className="space-y-3">
          {drafts.map((d) => (
            <GlassCard key={d.id} className="p-4 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  {renamingId === d.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        className="glass-input px-2.5 py-1 rounded text-xs flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => void handleRename(d.id)}
                        className="px-2.5 py-1 rounded bg-indigo-600 text-white text-xs"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <h2 className="text-sm font-semibold text-white truncate">{d.title}</h2>
                  )}
                  <p className="text-xs text-slate-300 line-clamp-2">{d.description}</p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 pt-1">
                    <StatusBadge label={`Method: ${d.inputMethod}`} variant="info" />
                    <StatusBadge label={`Stage: ${d.workflowStage}`} variant="neutral" />
                    <StatusBadge
                      label={d.processingStatus.replaceAll("_", " ")}
                      variant={d.processingStatus === "failed" ? "danger" : "success"}
                    />
                    <span className="inline-flex items-center gap-1">
                      <Paperclip className="w-3 h-3" /> {d._count.submissionAssets} attachment(s)
                    </span>
                    <span>· v{d.draftVersion} ({d._count.draftRevisions} revisions)</span>
                    <span>· Updated {new Date(d.updatedAt).toLocaleString()}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => router.push(`/problems/new?draftId=${d.id}`)}
                    className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                  >
                    Continue Editing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(d.id);
                      setRenameText(d.title);
                    }}
                    title="Rename Draft"
                    aria-label={`Rename ${d.title}`}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDuplicate(d.id)}
                    title="Duplicate Draft"
                    aria-label={`Duplicate ${d.title}`}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(d.id)}
                    title="Delete Draft"
                    aria-label={`Delete ${d.title}`}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/70 text-slate-300 hover:text-rose-200"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
