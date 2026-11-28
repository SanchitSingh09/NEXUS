"use client";

import React, { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { GlassCard } from "@/components/ui/GlassPrimitives";
import { MatchAssistantPanel } from "@/components/assistant/MatchAssistantPanel";

type SessionRow = { id: string; title: string; lastActiveAt: string };

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export default function AssistantPage() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    fetch("/api/v1/assistant/sessions")
      .then((r) => (r.ok ? r.json() : { data: { sessions: [] } }))
      .then((j) => {
        const list = j.data?.sessions ?? [];
        setSessions(list);
        if (list.length > 0 && !activeId) setActiveId(list[0].id);
      })
      .catch(() => {});
  }, [user, activeId]);

  const createNew = async () => {
    const res = await fetch("/api/v1/assistant/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfToken() },
      body: JSON.stringify({ title: "Assistant Session" }),
    });
    if (res.ok) {
      const j = await res.json();
      const sid = j.data?.session_id as string;
      setSessions((prev) => [{ id: sid, title: "Assistant Session", lastActiveAt: new Date().toISOString() }, ...prev]);
      setActiveId(sid);
    }
  };

  const deleteSess = async (id: string) => {
    await fetch(`/api/v1/assistant/sessions/${id}`, {
      method: "DELETE",
      headers: { "X-CSRF-Token": getCsrfToken() },
    });
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (activeId === id) setActiveId(null);
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <GlassCard>
          <p className="text-sm text-slate-200">Please sign in to use Match Assistant.</p>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grid grid-cols-1 lg:grid-cols-4 gap-6">
      <GlassCard className="space-y-4 lg:col-span-1">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-semibold text-white">Sessions</h1>
          <button
            type="button"
            onClick={() => void createNew()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>
        <div className="space-y-2">
          {sessions.map((s) => (
            <div
              key={s.id}
              className={`flex items-center justify-between p-2.5 rounded-xl text-xs cursor-pointer ${
                activeId === s.id ? "bg-indigo-600/30 border border-indigo-400/40 text-white" : "bg-slate-900/50 text-slate-300"
              }`}
              onClick={() => setActiveId(s.id)}
            >
              <span className="truncate">{s.title}</span>
              <button
                type="button"
                aria-label="Delete session"
                onClick={(e) => {
                  e.stopPropagation();
                  void deleteSess(s.id);
                }}
                className="text-slate-400 hover:text-rose-400"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </GlassCard>

      <div className="lg:col-span-3">
        <MatchAssistantPanel key={activeId ?? "new"} initialSessionId={activeId} />
      </div>
    </div>
  );
}
