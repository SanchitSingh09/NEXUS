"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { MailCheck, RefreshCw, Send, ArrowLeft, CheckCircle2, AlertCircle } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";

export function maskEmailAddress(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  if (local.length <= 2) return `${local[0] ?? "*"}*@${domain}`;
  return `${local.slice(0, 2)}${"*".repeat(Math.min(6, local.length - 2))}@${domain}`;
}

export function EmailVerificationGate({
  email,
  returnTo = "/problems/new",
}: {
  email: string;
  returnTo?: string;
}) {
  const { refreshUser } = useAuth();
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [feedback, setFeedback] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleResend = async () => {
    setSending(true);
    setFeedback(null);
    try {
      const res = await apiClient.post<{
        alreadyVerified?: boolean;
        cooldownSeconds?: number;
        message: string;
      }>("/auth/resend-verification", { next: returnTo });

      if (res.data.alreadyVerified) {
        await refreshUser();
        return;
      }
      setCooldown(res.data.cooldownSeconds ?? 60);
      setFeedback({ type: "success", text: res.data.message });
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 429) {
        setCooldown(60);
        setFeedback({ type: "error", text: err.message });
      } else {
        setFeedback({
          type: "error",
          text:
            err instanceof ApiClientError
              ? err.message
              : "Unable to send the verification email right now. Please try again.",
        });
      }
    } finally {
      setSending(false);
    }
  };

  const handleRefreshStatus = async () => {
    setRefreshing(true);
    setFeedback(null);
    try {
      const res = await apiClient.get<{ emailVerified: boolean }>("/auth/me");
      await refreshUser();
      if (!res.data.emailVerified) {
        setFeedback({
          type: "info",
          text: "We haven't detected your email verification yet. Please open the latest verification email and click its verification link.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Unable to check verification status right now. Please try again.",
      });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto py-4 space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600/15 border border-indigo-500/30 text-indigo-300">
            <MailCheck className="w-7 h-7" aria-hidden="true" />
          </div>

          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border border-amber-500/30 bg-amber-950/50 text-amber-200">
            Email Verification Required
          </span>

          <div className="space-y-2 max-w-lg">
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Verify Your Email Address
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Before submitting a societal challenge, please verify your email address. This helps maintain a trusted environment for meaningful research and collaboration.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-xs text-slate-400">Registered email address</p>
            <p className="text-sm font-semibold text-white font-mono mt-0.5">{maskEmailAddress(email)}</p>
          </div>
          <span className="text-xs text-slate-400">Link valid for 24 hours</span>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 p-4 space-y-2 text-xs text-slate-300">
          <p className="font-semibold text-slate-200">Next steps:</p>
          <ol className="list-decimal list-inside space-y-1 text-slate-400">
            <li>Open your inbox (or spam folder) for the verification message from NEXUS Match.</li>
            <li>Click the verification link inside the email to confirm your address.</li>
            <li>Return here and click &ldquo;I&apos;ve Verified My Email — Refresh Status&rdquo; to continue to the challenge form.</li>
          </ol>
        </div>

        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={`rounded-xl border px-4 py-3 text-xs flex items-start gap-2.5 ${
              feedback.type === "success"
                ? "border-emerald-500/40 bg-emerald-950/50 text-emerald-200"
                : feedback.type === "error"
                ? "border-rose-500/40 bg-rose-950/50 text-rose-200"
                : "border-indigo-500/40 bg-indigo-950/50 text-indigo-200"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleResend}
            disabled={sending || cooldown > 0}
            className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
          >
            <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
            {sending
              ? "Sending..."
              : cooldown > 0
              ? `Resend available in ${cooldown}s`
              : "Resend Verification Email"}
          </button>

          <button
            type="button"
            onClick={handleRefreshStatus}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl border border-slate-700 bg-slate-950/70 hover:bg-slate-800 disabled:opacity-50 text-slate-100 text-sm font-medium transition-colors"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
            {refreshing ? "Checking status..." : "I've Verified My Email — Refresh Status"}
          </button>
        </div>

        <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Return to Dashboard
          </Link>
          {process.env.NODE_ENV === "development" && (
            <Link href="/auth/dev-mailbox" className="text-indigo-300 hover:text-indigo-200">
              Open Dev Mailbox →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
