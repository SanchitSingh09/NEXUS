"use client";

import React from "react";
import { Mail, RefreshCw } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { GlassCard, StateView } from "@/components/ui/GlassPrimitives";

type DevEmail = {
  id: string;
  to: string;
  subject: string;
  text: string;
  sentAt: string;
};

export default function DevMailboxPage() {
  const { data, loading, error, refetch } = useApiQuery<{ messages: DevEmail[] }>("/auth/dev-mailbox");

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Mail className="w-6 h-6 text-indigo-300" aria-hidden="true" />
            Development Mailbox
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            In-memory email capture for local verification and password reset links.
          </p>
        </div>
        <button
          type="button"
          onClick={refetch}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-600 text-sm text-slate-200 hover:bg-slate-800/60"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          Refresh
        </button>
      </div>

      <StateView
        loading={loading}
        error={error}
        data={data?.messages ?? null}
        isEmpty={data?.messages.length === 0}
        onRetry={refetch}
        emptyTitle="No emails captured yet"
        emptyDescription="Trigger a signup or password reset to see the link here."
      >
        {(messages) => (
          <div className="space-y-4">
            {messages.map((m) => (
              <GlassCard key={m.id} className="space-y-2">
                <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-400">
                  <span>To: <strong className="text-slate-200">{m.to}</strong></span>
                  <span>{new Date(m.sentAt).toLocaleString()}</span>
                </div>
                <h2 className="text-base font-semibold text-white">{m.subject}</h2>
                <pre className="text-xs text-indigo-200 bg-slate-950/60 p-3 rounded-xl overflow-x-auto whitespace-pre-wrap">
                  {m.text}
                </pre>
              </GlassCard>
            ))}
          </div>
        )}
      </StateView>
    </div>
  );
}
