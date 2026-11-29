"use client";

import React, { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, AlertCircle, Send, ArrowRight } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";

function safeNextPath(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const nextPath = safeNextPath(searchParams.get("next"));
  const { user, refreshUser } = useAuth();

  const [status, setStatus] = useState<"loading" | "success" | "error">(
    token ? "loading" : "error"
  );
  const [message, setMessage] = useState(
    token ? "Verifying your email address..." : "Missing verification token."
  );
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;

    apiClient
      .post<{ message: string }>("/auth/verify-email", { token })
      .then(async (res) => {
        await refreshUser();
        setStatus("success");
        setMessage(res.data.message);
      })
      .catch((err) => {
        setStatus("error");
        setMessage(err instanceof ApiClientError ? err.message : "Verification failed or link expired.");
      });
  }, [token, refreshUser]);

  const handleRequestNew = async () => {
    setResending(true);
    setResendMsg(null);
    try {
      const res = await apiClient.post<{ message: string }>("/auth/resend-verification", {
        next: nextPath ?? "/problems/new",
      });
      setResendMsg(res.data.message);
    } catch (err) {
      setResendMsg(
        err instanceof ApiClientError ? err.message : "Unable to send a new verification email right now."
      );
    } finally {
      setResending(false);
    }
  };

  const destinationHref = user
    ? nextPath || "/dashboard"
    : `/auth/login${nextPath ? `?callbackUrl=${encodeURIComponent(nextPath)}` : ""}`;

  const destinationLabel = user
    ? nextPath === "/problems/new"
      ? "Continue to Submit a Challenge"
      : "Go to Dashboard"
    : "Sign In to Continue";

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center space-y-5">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600/15 border border-indigo-500/30 mx-auto">
          {status === "success" ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-400" aria-hidden="true" />
          ) : status === "error" ? (
            <AlertCircle className="w-6 h-6 text-rose-400" aria-hidden="true" />
          ) : (
            <span className="h-5 w-5 rounded-full border-2 border-indigo-400 border-t-transparent animate-spin" />
          )}
        </div>

        <h1 className="text-2xl font-bold text-white">Email Verification</h1>

        <p
          role={status === "error" ? "alert" : "status"}
          className={`text-sm leading-relaxed ${
            status === "success" ? "text-emerald-300" : status === "error" ? "text-rose-300" : "text-slate-300"
          }`}
        >
          {message}
        </p>

        {resendMsg && (
          <p className="text-xs text-indigo-300 bg-indigo-950/40 border border-indigo-500/30 rounded-lg px-3 py-2">
            {resendMsg}
          </p>
        )}

        {status === "success" && (
          <Link
            href={destinationHref}
            className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"
          >
            <span>{destinationLabel}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        )}

        {status === "error" && (
          <div className="flex flex-col gap-2.5 pt-1">
            {user && !user.emailVerified && (
              <button
                type="button"
                onClick={handleRequestNew}
                disabled={resending}
                className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                {resending ? "Sending..." : "Request New Verification Email"}
              </button>
            )}
            <Link
              href={destinationHref}
              className="inline-flex items-center justify-center h-10 px-5 rounded-xl border border-slate-700 bg-slate-950/70 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors"
            >
              {user ? "Return to Dashboard" : "Go to Sign In"}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="max-w-md mx-auto px-4 py-16 text-center text-slate-300">Verifying...</div>}>
      <VerifyEmailContent />
    </Suspense>
  );
}
