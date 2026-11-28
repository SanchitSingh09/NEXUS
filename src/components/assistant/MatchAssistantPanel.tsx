"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Send,
  Square,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from "lucide-react";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

type ActivityStep = {
  step?: number;
  tool?: string;
  summary: string;
  latency_ms?: number;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant" | "system_notice";
  content: string;
  runId?: string;
  activities?: ActivityStep[];
  memoriesUsed?: Array<{ id: string; key: string; value: string }>;
};

type PendingAction = {
  pending_id: string;
  tool_name: string;
  preview: { summary: string; editable_message?: string };
  expires_at: string;
};

const SUGGESTED_PROMPTS = [
  "Find a team for this problem",
  "Who has worked on similar issues?",
  "Compare my top three",
  "What is missing in my problem description?",
];

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)nexus_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export function MatchAssistantPanel({
  problemId,
  initialSessionId,
}: {
  problemId?: string | null;
  initialSessionId?: string | null;
}) {
  const [sessionId, setSessionId] = useState<string | null>(initialSessionId ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<"idle" | "running" | "awaiting_confirmation" | "step_limit">("idle");
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [editableOutreach, setEditableOutreach] = useState("");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [expandedTimeline, setExpandedTimeline] = useState<Record<string, boolean>>({});
  const [feedbackSent, setFeedbackSent] = useState<Record<string, string>>({});

  const inputRef = useRef<HTMLInputElement | null>(null);
  const esRef = useRef<EventSource | null>(null);
  const msgCounterRef = useRef(0);

  useEffect(() => {
    if (!initialSessionId) return;
    fetch(`/api/v1/assistant/sessions/${initialSessionId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.data?.messages) {
          setSessionId(initialSessionId);
          setMessages(
            j.data.messages.map((m: { id: string; role: "user" | "assistant"; content: string; runId?: string }) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              runId: m.runId,
            }))
          );
        }
      })
      .catch(() => {});
  }, [initialSessionId]);

  const ensureSession = async (): Promise<string | null> => {
    if (sessionId) return sessionId;
    const res = await fetch("/api/v1/assistant/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfToken() },
      body: JSON.stringify({ problem_id: problemId ?? null }),
    });
    if (!res.ok) {
      setErrorBanner("Assistant is temporarily unavailable.");
      return null;
    }
    const j = await res.json();
    const sid = j.data?.session_id as string;
    setSessionId(sid);
    return sid;
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || status === "running") return;
    setErrorBanner(null);
    setInput("");

    const sid = await ensureSession();
    if (!sid) return;

    msgCounterRef.current += 1;
    const seq = msgCounterRef.current;
    const userMsgId = `u-${seq}`;
    const asstMsgId = `a-${seq}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: text },
      { id: asstMsgId, role: "assistant", content: "", activities: [], memoriesUsed: [] },
    ]);
    setStatus("running");

    const res = await fetch(`/api/v1/assistant/sessions/${sid}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfToken() },
      body: JSON.stringify({ content: text }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setErrorBanner(err?.error?.message || "Could not send message to assistant.");
      setStatus("idle");
      return;
    }

    const j = await res.json();
    const runId = j.data?.run_id as string;
    const streamUrl = j.data?.stream_url as string;
    setActiveRunId(runId);

    const es = new EventSource(streamUrl);
    esRef.current = es;

    es.addEventListener("memory_used", (ev) => {
      const d = JSON.parse((ev as MessageEvent).data);
      setMessages((prev) => prev.map((m) => (m.id === asstMsgId ? { ...m, memoriesUsed: d.memories ?? [] } : m)));
    });

    es.addEventListener("observation", (ev) => {
      const d = JSON.parse((ev as MessageEvent).data);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === asstMsgId
            ? {
                ...m,
                activities: [
                  ...(m.activities ?? []),
                  { tool: d.tool, summary: d.summary || `Ran ${d.tool}`, latency_ms: d.latency_ms },
                ],
              }
            : m
        )
      );
    });

    es.addEventListener("token", (ev) => {
      const d = JSON.parse((ev as MessageEvent).data);
      setMessages((prev) => prev.map((m) => (m.id === asstMsgId ? { ...m, content: m.content + (d.token || "") } : m)));
    });

    es.addEventListener("final", (ev) => {
      const d = JSON.parse((ev as MessageEvent).data);
      setMessages((prev) => prev.map((m) => (m.id === asstMsgId ? { ...m, runId, content: d.answer || m.content } : m)));
      if (d.step_limit) setStatus("step_limit");
    });

    es.addEventListener("confirmation_request", (ev) => {
      const pa = JSON.parse((ev as MessageEvent).data) as PendingAction;
      setPendingAction(pa);
      setEditableOutreach(pa.preview?.editable_message ?? "");
      setStatus("awaiting_confirmation");
    });

    es.addEventListener("error", (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data);
        setErrorBanner(d.message || "Assistant encountered an error.");
      } catch {
        // stream closed
      }
      es.close();
      setStatus("idle");
    });

    es.addEventListener("done", (ev) => {
      const d = JSON.parse((ev as MessageEvent).data);
      if (d.status === "awaiting_confirmation") {
        setStatus("awaiting_confirmation");
      } else if (d.status === "step_limit") {
        setStatus("step_limit");
      } else {
        setStatus("idle");
      }
      es.close();
      inputRef.current?.focus();
    });
  };

  const stopRun = async () => {
    if (activeRunId) {
      await fetch(`/api/v1/assistant/runs/${activeRunId}/cancel`, {
        method: "POST",
        headers: { "X-CSRF-Token": getCsrfToken() },
      });
    }
    esRef.current?.close();
    setStatus("idle");
  };

  const handleConfirm = async () => {
    if (!pendingAction) return;
    const body = editableOutreach ? { edits: { message_text: editableOutreach } } : {};
    const res = await fetch(`/api/v1/assistant/actions/${pendingAction.pending_id}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfToken() },
      body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    setMessages((prev) => [
      ...prev,
      {
        id: `sys-${Date.now()}`,
        role: "system_notice",
        content: res.ok ? `Action executed: ${j.data?.summary || pendingAction.tool_name}` : `Action failed: ${j?.error?.message || "error"}`,
      },
    ]);
    setPendingAction(null);
    setStatus("idle");
  };

  const handleReject = async () => {
    if (!pendingAction) return;
    await fetch(`/api/v1/assistant/actions/${pendingAction.pending_id}/reject`, {
      method: "POST",
      headers: { "X-CSRF-Token": getCsrfToken() },
    });
    setMessages((prev) => [
      ...prev,
      { id: `sys-${Date.now()}`, role: "system_notice", content: "Pending action rejected. Nothing was sent or modified." },
    ]);
    setPendingAction(null);
    setStatus("idle");
  };

  const sendFeedback = async (runId: string, rating: "up" | "down") => {
    await fetch("/api/v1/assistant/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfToken() },
      body: JSON.stringify({ runId, rating }),
    });
    setFeedbackSent((prev) => ({ ...prev, [runId]: rating }));
  };

  return (
    <GlassCard className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot className="w-5 h-5 text-indigo-300" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-white">Match Assistant</h2>
          {status !== "idle" && <StatusBadge label={status.replace("_", " ")} variant="info" />}
        </div>
        <Link href="/assistant/memory" className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:underline">
          <Brain className="w-3.5 h-3.5" aria-hidden="true" />
          Memory &amp; Preferences
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        {SUGGESTED_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => void sendMessage(p)}
            disabled={status === "running"}
            className="px-2.5 py-1 rounded-full bg-slate-800/80 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
          >
            {p}
          </button>
        ))}
      </div>

      {errorBanner && (
        <div role="alert" className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{errorBanner}</span>
        </div>
      )}

      <div
        aria-live="polite"
        className="space-y-3 max-h-[420px] overflow-y-auto pr-1"
      >
        {messages.map((m) => (
          <div
            key={m.id}
            className={`p-3.5 rounded-xl text-sm ${
              m.role === "user"
                ? "bg-indigo-600/30 border border-indigo-500/30 text-white ml-8"
                : m.role === "system_notice"
                ? "bg-slate-800/60 border border-slate-700 text-xs text-slate-300"
                : "bg-slate-900/60 border border-slate-700/60 text-slate-200 mr-6 space-y-2"
            }`}
          >
            {m.memoriesUsed && m.memoriesUsed.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {m.memoriesUsed.map((mem) => (
                  <span key={mem.id} className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 text-[11px]">
                    Using your preference: {mem.key}={mem.value}
                  </span>
                ))}
              </div>
            )}

            <p className="whitespace-pre-wrap leading-relaxed">{m.content || (status === "running" ? "Thinking..." : "")}</p>

            {m.activities && m.activities.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setExpandedTimeline((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                  className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200"
                >
                  {expandedTimeline[m.id] ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  What the assistant did ({m.activities.length} step{m.activities.length === 1 ? "" : "s"})
                </button>
                {expandedTimeline[m.id] && (
                  <ul className="mt-2 space-y-1 text-xs text-slate-300 pl-3 border-l border-slate-700">
                    {m.activities.map((a, idx) => (
                      <li key={idx}>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-indigo-200 mr-1.5">{a.tool}</span>
                        <span>{a.summary}</span>
                        {typeof a.latency_ms === "number" && <span className="text-slate-500 ml-1">({a.latency_ms} ms)</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {m.role === "assistant" && m.runId && (
              <div className="flex items-center gap-2 pt-1 text-xs text-slate-400">
                <button
                  type="button"
                  aria-label="Thumbs up assistant response"
                  onClick={() => void sendFeedback(m.runId!, "up")}
                  className={feedbackSent[m.runId] === "up" ? "text-emerald-400" : "hover:text-white"}
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Thumbs down assistant response"
                  onClick={() => void sendFeedback(m.runId!, "down")}
                  className={feedbackSent[m.runId] === "down" ? "text-rose-400" : "hover:text-white"}
                >
                  <ThumbsDown className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {pendingAction && (
        <div role="dialog" aria-label="Confirm pending action" className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/40 space-y-3">
          <p className="text-xs font-semibold text-amber-200">Confirmation Required ({pendingAction.tool_name})</p>
          <p className="text-xs text-slate-200">{pendingAction.preview?.summary}</p>
          {pendingAction.preview?.editable_message !== undefined && (
            <textarea
              aria-label="Edit outreach message"
              value={editableOutreach}
              onChange={(e) => setEditableOutreach(e.target.value)}
              rows={3}
              className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            />
          )}
          <p className="text-[11px] text-slate-400">Nothing has been sent yet. Expires at {new Date(pendingAction.expires_at).toLocaleTimeString()}.</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Approve
            </button>
            <button
              type="button"
              onClick={() => void handleReject()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs"
            >
              <XCircle className="w-3.5 h-3.5" />
              Reject
            </button>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="flex gap-2"
      >
        <input
          ref={inputRef}
          type="text"
          value={input}
          maxLength={2000}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Match Assistant (e.g. Find available water experts and compare top 3)..."
          className="flex-1 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white placeholder-slate-400"
        />
        {status === "running" ? (
          <button
            type="button"
            onClick={() => void stopRun()}
            className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-rose-600 text-white text-sm"
          >
            <Square className="w-4 h-4" />
            Stop
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm"
          >
            <Send className="w-4 h-4" />
            Send
          </button>
        )}
      </form>
    </GlassCard>
  );
}
