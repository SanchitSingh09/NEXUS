"use client";

import React, { useState } from "react";
import Link from "next/link";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { GlassCard } from "@/components/ui/GlassPrimitives";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.post<{ message: string }>("/auth/forgot-password", { email });
      setMessage(res.data.message);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Request failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <GlassCard className="space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white">Forgot Password</h1>
          <p className="text-sm text-slate-300 mt-1">
            Enter your email to receive a 30-minute single-use reset link.
          </p>
        </div>

        {message ? (
          <div role="status" className="p-4 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-sm text-emerald-200 text-center space-y-3">
            <p>{message}</p>
            {process.env.NODE_ENV === "development" && (
              <Link href="/auth/dev-mailbox" className="block text-xs text-indigo-300 underline">
                Open Dev Mailbox
              </Link>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div role="alert" className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-sm text-rose-200">
                {error}
              </div>
            )}
            <div>
              <label htmlFor="reset-email" className="block text-sm font-medium text-slate-200 mb-1.5">
                Email Address
              </label>
              <input
                id="reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium text-sm"
            >
              {submitting ? "Sending..." : "Send Reset Link"}
            </button>
          </form>
        )}

        <p className="text-center text-sm">
          <Link href="/auth/login" className="text-indigo-300 hover:text-indigo-200">
            Back to Sign In
          </Link>
        </p>
      </GlassCard>
    </div>
  );
}
