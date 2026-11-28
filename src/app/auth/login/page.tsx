"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { useApiQuery } from "@/hooks/useApi";
import { GlassCard } from "@/components/ui/GlassPrimitives";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/dashboard";
  const oauthError = searchParams.get("error");
  const { refreshUser, showToast } = useAuth();
  const providers = useApiQuery<{ google: boolean }>("/auth/providers");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(
    oauthError ? "Google sign-in could not be completed. Please try again." : null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiClient.post("/auth/login", { email, password, rememberMe });
      await refreshUser();
      showToast("Welcome back to NEXUS Match!", "success");
      router.push(callbackUrl);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError("Unable to sign in. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <GlassCard className="space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white">Sign in to NEXUS Match</h1>
          <p className="text-sm text-slate-300 mt-1">
            Access your challenges, profile, and partnerships
          </p>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-sm text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-slate-200 mb-1.5">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              placeholder="you@institution.org"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-200">
                Password
              </label>
              <Link href="/auth/forgot-password" className="text-xs text-indigo-300 hover:text-indigo-200">
                Forgot password?
              </Link>
            </div>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded border-slate-500 bg-slate-800 text-indigo-600"
            />
            Keep me signed in for 30 days
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium text-sm transition-colors"
          >
            {submitting ? "Signing in..." : "Sign In"}
          </button>
        </form>

        {providers.data?.google && (
          <div className="pt-2 border-t border-slate-700/50">
            <a
              href="/api/v1/auth/google"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-600 hover:bg-slate-800/70 text-slate-100 text-sm font-medium transition-colors"
            >
              Continue with Google
            </a>
          </div>
        )}

        <p className="text-center text-sm text-slate-300">
          Don&apos;t have an account?{" "}
          <Link href="/auth/signup" className="text-indigo-300 hover:text-indigo-200 font-medium">
            Create one
          </Link>
        </p>
      </GlassCard>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="max-w-md mx-auto px-4 py-14 text-center text-slate-300">Loading...</div>}>
      <LoginForm />
    </Suspense>
  );
}
