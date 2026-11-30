"use client";

import React, { useState } from "react";
import { MessageSquare, Plus, Edit2, Trash2, X, Check, Clock } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassPrimitives";
import { apiClient } from "@/lib/api/client";

type Note = {
  id: string;
  content: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
};

type EvaluationNotesModalProps = {
  shortlistItemId: string;
  candidateName: string;
  initialNotes: Note[];
  currentUserId?: string;
  onClose: () => void;
  onNotesUpdated: () => void;
};

export function EvaluationNotesModal({
  shortlistItemId,
  candidateName,
  initialNotes,
  currentUserId,
  onClose,
  onNotesUpdated,
}: EvaluationNotesModalProps) {
  const [notes, setNotes] = useState<Note[]>(initialNotes);
  const [newNoteContent, setNewNoteContent] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteContent.trim() || saving) return;

    setSaving(true);
    setError(null);

    try {
      const res = await apiClient.post<Note>(`/shortlists/items/${shortlistItemId}/notes`, {
        content: newNoteContent.trim(),
      });
      setNotes((prev) => [res.data, ...prev]);
      setNewNoteContent("");
      onNotesUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to add note");
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (note: Note) => {
    setEditingNoteId(note.id);
    setEditContent(note.content);
  };

  const handleSaveEdit = async (noteId: string) => {
    if (!editContent.trim() || saving) return;
    setSaving(true);
    setError(null);

    try {
      const res = await apiClient.patch<Note>(`/shortlists/notes/${noteId}`, {
        content: editContent.trim(),
      });
      setNotes((prev) => prev.map((n) => (n.id === noteId ? res.data : n)));
      setEditingNoteId(null);
      setEditContent("");
      onNotesUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update note");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (saving) return;
    setSaving(true);
    setError(null);

    try {
      await apiClient.delete(`/shortlists/notes/${noteId}`);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      onNotesUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete note");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <GlassCard className="w-full max-w-xl max-h-[85vh] flex flex-col p-6 space-y-5 border-violet-500/30 shadow-2xl bg-slate-900/95 overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-violet-500/10 border border-violet-500/30 flex items-center justify-center text-violet-400">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-100">Private Evaluation Notes</h3>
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

        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* New Note Form */}
        <form onSubmit={handleAddNote} className="space-y-3">
          <label className="block text-xs font-medium text-slate-300">
            Add New Evaluation Note <span className="text-slate-500">(Private to challenge evaluators)</span>
          </label>
          <textarea
            value={newNoteContent}
            onChange={(e) => setNewNoteContent(e.target.value)}
            placeholder="Record observations, specific questions to ask, relevance to sub-problems..."
            rows={3}
            className="w-full p-3 rounded-xl bg-slate-950/60 border border-slate-700/80 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-violet-500/80 transition-colors resize-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !newNoteContent.trim()}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-50 transition-colors flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              {saving ? "Adding..." : "Add Note"}
            </button>
          </div>
        </form>

        {/* Existing Notes List */}
        <div className="flex-1 overflow-y-auto space-y-3 pr-1 min-h-[150px]">
          <div className="text-xs font-medium text-slate-400 uppercase tracking-wider pb-1">
            Recorded Notes ({notes.length})
          </div>

          {notes.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
              No private notes recorded yet for this candidate.
            </div>
          ) : (
            notes.map((note) => {
              const isOwner = note.authorId === currentUserId;
              const isEditing = editingNoteId === note.id;

              return (
                <div
                  key={note.id}
                  className="p-3.5 rounded-xl bg-slate-950/40 border border-slate-800/80 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 text-slate-400">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-300">{note.authorName}</span>
                      <span className="flex items-center gap-1 text-[11px] text-slate-500">
                        <Clock className="w-3 h-3" />
                        {new Date(note.createdAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    {isOwner && !isEditing && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(note)}
                          className="p-1 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded"
                          title="Edit note"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(note.id)}
                          className="p-1 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded"
                          title="Delete note"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="space-y-2">
                      <textarea
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        rows={3}
                        className="w-full p-2.5 rounded-lg bg-slate-900 border border-violet-500 text-xs text-slate-100 focus:outline-none resize-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingNoteId(null)}
                          className="px-2.5 py-1 rounded text-[11px] text-slate-400 hover:bg-slate-800"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(note.id)}
                          disabled={saving || !editContent.trim()}
                          className="px-2.5 py-1 rounded text-[11px] bg-violet-600 hover:bg-violet-500 text-white flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-slate-200 whitespace-pre-wrap leading-relaxed">{note.content}</p>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 border border-slate-700 transition-colors"
          >
            Done
          </button>
        </div>
      </GlassCard>
    </div>
  );
}
