"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Trash2 } from "lucide-react";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type MemoryRow = {
  id: string;
  key: string;
  value: string;
  scope: string;
  useCount: number;
  lastUsedAt: string;
};

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export default function AssistantMemoryPage() {
  const [memories, setMemories] = useState<MemoryRow[]>([]);

  useEffect(() => {
    fetch("/api/v1/assistant/memory")
      .then((r) => (r.ok ? r.json() : { data: { memories: [] } }))
      .then((j) => setMemories(j.data?.memories ?? []));
  }, []);

  const deleteOne = async (id: string) => {
    await fetch(`/api/v1/assistant/memory/${id}`, {
      method: "DELETE",
      headers: { "X-CSRF-Token": getCsrfToken() },
    });
    setMemories((prev) => prev.filter((m) => m.id !== id));
  };

  const forgetAll = async () => {
    await fetch("/api/v1/assistant/memory", {
      method: "DELETE",
      headers: { "X-CSRF-Token": getCsrfToken() },
    });
    setMemories([]);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(memories, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nexus-assistant-memory.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 space-y-6">
      <Link href="/assistant" className="inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-white">
        <ArrowLeft className="w-4 h-4" />
        Back to Assistant
      </Link>

      <GlassCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Assistant Memory &amp; Preferences</h1>
            <p className="text-xs text-slate-300">Only preferences you explicitly confirmed are stored here. Idle memories expire after 180 days.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={exportJson} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200">
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
            <button type="button" onClick={() => void forgetAll()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600/80 text-xs text-white">
              <Trash2 className="w-3.5 h-3.5" />
              Forget Everything
            </button>
          </div>
        </div>

        {memories.length === 0 ? (
          <p className="text-sm text-slate-400">No stored preferences.</p>
        ) : (
          <div className="space-y-2">
            {memories.map((m) => (
              <div key={m.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-900/60 border border-slate-700 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{m.key}</span>
                    <StatusBadge label={m.scope} variant="neutral" />
                  </div>
                  <p className="text-slate-300">{m.value}</p>
                </div>
                <button type="button" aria-label="Delete memory" onClick={() => void deleteOne(m.id)} className="text-slate-400 hover:text-rose-400">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
