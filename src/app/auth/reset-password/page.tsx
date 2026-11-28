"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { GlassCard } from "@/components/ui/GlassPrimitives";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.post<{ message: string }>("/auth/reset-password", {
        token,
        password,
        confirmPassword,
      });
      setSuccessMsg(res.data.message);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const details = err.details as { password?: string[]; token?: string[] } | undefined;
        setError(details?.password?.[0] || details?.token?.[0] || err.message);
      } else {
        setError("Reset failed.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <GlassCard className="space-y-5">
        <h1 className="text-2xl font-bold text-white text-center">Reset Password</h1>
        {successMsg ? (
          <div className="text-center space-y-4">
            <div role="status" className="p-4 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-sm text-emerald-200">
              {successMsg}
            </div>
            <Link href="/auth/login" className="inline-block px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium">
              Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div role="alert" className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-sm text-rose-200">
                {error}
              </div>
            )}
            <div>
              <label htmlFor="new-pwd" className="block text-sm font-medium text-slate-200 mb-1.5">
                New Password
              </label>
              <input
                id="new-pwd"
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
            </div>
            <div>
              <label htmlFor="confirm-pwd" className="block text-sm font-medium text-slate-200 mb-1.5">
                Confirm New Password
              </label>
              <input
                id="confirm-pwd"
                type="password"
                required
                minLength={10}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !token}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium text-sm"
            >
              {submitting ? "Updating..." : "Reset Password"}
            </button>
          </form>
        )}
      </GlassCard>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="max-w-md mx-auto px-4 py-16 text-center text-slate-300">Loading...</div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
