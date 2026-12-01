"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { useI18n } from "@/components/i18n/I18nProvider";
import { useApiQuery } from "@/hooks/useApi";
import { GlassCard } from "@/components/ui/GlassPrimitives";

function LoginForm() {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const rawCallback = searchParams.get("callbackUrl");
  // Sanitize callbackUrl to prevent open redirects (must start with single /)
  const callbackUrl = (rawCallback && rawCallback.startsWith("/") && !rawCallback.startsWith("//"))
    ? rawCallback
    : "/dashboard";
  const oauthError = searchParams.get("error");
  const { user, loading: authLoading, refreshUser, showToast } = useAuth();
  const providers = useApiQuery<{ google: boolean }>("/auth/providers");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(
    oauthError ? "Google sign-in could not be completed. Please try again." : null
  );

  // If already authenticated, redirect to destination
  React.useEffect(() => {
    if (!authLoading && user) {
      window.location.href = callbackUrl;
    }
  }, [authLoading, user, callbackUrl]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiClient.post("/auth/login", { email, password, rememberMe });
      await refreshUser();
      showToast("Welcome back to NEXUS Match!", "success");
      // Use window.location.href to bypass Next.js client-side router cache
      // and ensure clean server-side session cookie evaluation
      window.location.href = callbackUrl;
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError("Unable to sign in. Please try again.");
      }
      setSubmitting(false);
    }
  };

  if (user) {
    return (
      <div className="max-w-md mx-auto px-4 py-14 text-center">
        <GlassCard className="space-y-4">
          <div className="inline-block w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          <h2 className="text-lg font-semibold text-white">Already signed in</h2>
          <p className="text-sm text-slate-300">
            Welcome back, {user.fullName}. Redirecting...
          </p>
          <a
            href={callbackUrl}
            className="inline-block mt-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors"
          >
            Click here if you are not redirected
          </a>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <GlassCard className="space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white">{t("auth.loginTitle")}</h1>
          <p className="text-sm text-slate-300 mt-1">
            {t("auth.loginSubtitle")}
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
              {t("auth.email")}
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
                {t("auth.password")}
              </label>
              <Link href="/auth/forgot-password" className="text-xs text-indigo-300 hover:text-indigo-200">
                {t("auth.forgotPassword")}
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="glass-input w-full px-3.5 py-2.5 pr-10 rounded-xl text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded border-slate-500 bg-slate-800 text-indigo-600"
            />
            {t("auth.rememberMe")}
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium text-sm transition-colors"
          >
            {submitting ? t("auth.signingIn") : t("nav.signin")}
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
          {t("auth.noAccount")}{" "}
          <Link href="/auth/signup" className="text-indigo-300 hover:text-indigo-200 font-medium">
            {t("auth.createOne")}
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
