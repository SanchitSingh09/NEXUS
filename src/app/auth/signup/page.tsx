"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useI18n } from "@/components/i18n/I18nProvider";
import { GlassCard } from "@/components/ui/GlassPrimitives";

function getPasswordStrength(password: string) {
  let score = 0;
  if (password.length >= 10) score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[a-z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  return score;
}

export default function SignUpPage() {
  const { t } = useI18n();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"citizen" | "researcher" | "expert">("citizen");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const strength = useMemo(() => getPasswordStrength(password), [password]);
  const strengthLabels = ["Very weak", "Weak", "Fair", "Needs 1 more rule", "Almost there (check all 5 rules)", "Valid & Strong"];
  const strengthColors = ["bg-rose-500", "bg-rose-500", "bg-amber-500", "bg-amber-400", "bg-amber-400", "bg-emerald-500"];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.post<{ message: string }>("/auth/signup", {
        fullName,
        email,
        role,
        password,
      });
      setSuccessMsg(res.data.message);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const details = err.details as
          | {
              password?: string[];
              fieldErrors?: Record<string, string[] | undefined>;
            }
          | undefined;
        const firstFieldErr = details?.fieldErrors
          ? Object.values(details.fieldErrors).flat().find(Boolean)
          : undefined;
        setError(details?.password?.[0] || firstFieldErr || err.message);
      } else {
        setError("Failed to create account.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <GlassCard className="space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white">{t("auth.signupTitle")}</h1>
          <p className="text-sm text-slate-300 mt-1">
            {t("auth.signupSubtitle")}
          </p>
        </div>

        {successMsg ? (
          <div className="space-y-4 text-center">
            <div role="status" className="p-4 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-sm text-emerald-200">
              {successMsg}
            </div>
            <div className="flex flex-col gap-2">
              <Link href="/auth/login" className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium">
                Proceed to Sign In
              </Link>
              {process.env.NODE_ENV === "development" && (
                <Link href="/auth/dev-mailbox" className="text-xs text-indigo-300 hover:underline">
                  Open Dev Mailbox to view verification link
                </Link>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div role="alert" className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-sm text-rose-200">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="signup-name" className="block text-sm font-medium text-slate-200 mb-1.5">
                {t("auth.fullName")}
              </label>
              <input
                id="signup-name"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                placeholder="Dr. Amina Okafor"
              />
            </div>

            <div>
              <label htmlFor="signup-email" className="block text-sm font-medium text-slate-200 mb-1.5">
                {t("auth.email")}
              </label>
              <input
                id="signup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                placeholder="you@university.edu"
              />
            </div>

            <div>
              <label htmlFor="signup-role" className="block text-sm font-medium text-slate-200 mb-1.5">
                {t("auth.role")}
              </label>
              <select
                id="signup-role"
                value={role}
                onChange={(e) => setRole(e.target.value as "citizen" | "researcher" | "expert")}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              >
                <option value="citizen">{t("auth.roleCitizen")}</option>
                <option value="researcher">{t("auth.roleResearcher")}</option>
                <option value="expert">{t("auth.roleExpert")}</option>
              </select>
            </div>

            <div>
              <label htmlFor="signup-password" className="block text-sm font-medium text-slate-200 mb-1.5">
                {t("auth.password")}
              </label>
              <div className="relative">
                <input
                  id="signup-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="glass-input w-full px-3.5 py-2.5 pr-10 rounded-xl text-sm"
                  aria-describedby="password-policy-hint"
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
              <div className="mt-2 space-y-1">
                <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${strengthColors[strength]}`}
                    style={{ width: `${(strength / 5) * 100}%` }}
                  />
                </div>
                <p id="password-policy-hint" className="text-xs text-slate-400">
                  Strength: <span className="text-slate-200">{strengthLabels[strength]}</span> — min 10 chars, upper &amp; lowercase, number, special character.
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium text-sm transition-colors"
            >
              {submitting ? t("auth.creatingAccount") : t("auth.createAccount")}
            </button>
          </form>
        )}

        <p className="text-center text-sm text-slate-300">
          {t("auth.haveAccount")}{" "}
          <Link href="/auth/login" className="text-indigo-300 hover:text-indigo-200 font-medium">
            {t("nav.signin")}
          </Link>
        </p>
      </GlassCard>
    </div>
  );
}
