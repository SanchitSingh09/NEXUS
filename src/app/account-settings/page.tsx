"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

export default function AccountSettingsPage() {
  const { user, logout, refreshUser, showToast } = useAuth();
  const router = useRouter();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdPending, setPwdPending] = useState(false);

  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailPending, setEmailPending] = useState(false);

  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deletePending, setDeletePending] = useState(false);
  const [feedbackOptOut, setFeedbackOptOut] = useState(false);

  React.useEffect(() => {
    if (!user) return;
    fetch("/api/v1/auth/account")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.data) setFeedbackOptOut(Boolean(j.data.feedbackOptOut));
      })
      .catch(() => {});
  }, [user]);

  const toggleFeedbackOptOut = async () => {
    const nextVal = !feedbackOptOut;
    try {
      await apiClient.patch("/auth/account", { feedbackOptOut: nextVal });
      setFeedbackOptOut(nextVal);
      showToast("Feedback preference updated.", "success");
    } catch {
      showToast("Could not update preference.", "error");
    }
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <GlassCard>
          <p className="text-slate-300">Please sign in to manage your account settings.</p>
        </GlassCard>
      </div>
    );
  }

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdPending(true);
    try {
      await apiClient.post("/auth/change-password", {
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showToast("Password changed successfully.", "success");
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Failed to change password.", "error");
    } finally {
      setPwdPending(false);
    }
  };

  const handleEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailPending(true);
    try {
      await apiClient.post("/auth/change-email", { newEmail, password: emailPassword });
      setNewEmail("");
      setEmailPassword("");
      await refreshUser();
      showToast("Email updated. Please verify your new address.", "success");
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Failed to change email.", "error");
    } finally {
      setEmailPending(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeletePending(true);
    try {
      await apiClient.delete("/auth/account", { confirmation: deleteConfirm });
      showToast("Account deleted and anonymised.", "info");
      await refreshUser();
      router.push("/");
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Account deletion failed.", "error");
    } finally {
      setDeletePending(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">Account Settings</h1>
        <p className="text-sm text-slate-300 mt-1">
          Signed in as <strong className="text-white">{user.email}</strong> ({user.role})
        </p>
      </div>

      <GlassCard className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Active Sessions</h2>
          <p className="text-sm text-slate-300">
            Status: <StatusBadge label={user.emailVerified ? "Email Verified" : "Pending Verification"} variant={user.emailVerified ? "success" : "warning"} />
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await logout(true);
            router.push("/auth/login");
          }}
          className="px-4 py-2 rounded-xl border border-rose-500/50 text-rose-200 hover:bg-rose-950/60 text-sm font-medium"
        >
          Sign Out of All Devices
        </button>
      </GlassCard>

      <GlassCard className="space-y-4">
        <h2 className="text-lg font-semibold text-white">Change Password</h2>
        <form onSubmit={handlePasswordChange} className="space-y-3">
          <div>
            <label htmlFor="cur-pwd" className="block text-sm text-slate-200 mb-1">Current Password</label>
            <input id="cur-pwd" type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="glass-input w-full px-3 py-2 rounded-xl text-sm" />
          </div>
          <div>
            <label htmlFor="new-pwd-s" className="block text-sm text-slate-200 mb-1">New Password</label>
            <input id="new-pwd-s" type="password" required minLength={10} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="glass-input w-full px-3 py-2 rounded-xl text-sm" />
          </div>
          <div>
            <label htmlFor="conf-pwd-s" className="block text-sm text-slate-200 mb-1">Confirm New Password</label>
            <input id="conf-pwd-s" type="password" required minLength={10} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="glass-input w-full px-3 py-2 rounded-xl text-sm" />
          </div>
          <button type="submit" disabled={pwdPending} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium">
            {pwdPending ? "Updating..." : "Update Password"}
          </button>
        </form>
      </GlassCard>

      <GlassCard className="space-y-4">
        <h2 className="text-lg font-semibold text-white">Change Email Address</h2>
        <form onSubmit={handleEmailChange} className="space-y-3">
          <div>
            <label htmlFor="new-email-s" className="block text-sm text-slate-200 mb-1">New Email</label>
            <input id="new-email-s" type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="glass-input w-full px-3 py-2 rounded-xl text-sm" />
          </div>
          <div>
            <label htmlFor="email-pwd-s" className="block text-sm text-slate-200 mb-1">Confirm Password</label>
            <input id="email-pwd-s" type="password" required value={emailPassword} onChange={(e) => setEmailPassword(e.target.value)} className="glass-input w-full px-3 py-2 rounded-xl text-sm" />
          </div>
          <button type="submit" disabled={emailPending} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium">
            {emailPending ? "Updating..." : "Update Email"}
          </button>
        </form>
      </GlassCard>

      <GlassCard className="space-y-3">
        <h2 className="text-lg font-semibold text-white">Ranking &amp; Feedback Privacy</h2>
        <p className="text-xs text-slate-300">
          Your accept/reject decisions help improve match quality. We don&apos;t use your messages or comments to train models.
        </p>
        <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={!feedbackOptOut}
            onChange={() => void toggleFeedbackOptOut()}
            className="rounded border-slate-600 bg-slate-900"
          />
          Use my feedback to improve rankings
        </label>
      </GlassCard>

      <GlassCard className="space-y-4 border-rose-500/40">
        <h2 className="text-lg font-semibold text-rose-300">Delete Account</h2>
        <p className="text-sm text-slate-300">
          This soft-deletes your account and anonymises personal fields. Type <code>DELETE MY ACCOUNT</code> to confirm.
        </p>
        <form onSubmit={handleDeleteAccount} className="space-y-3">
          <input
            type="text"
            aria-label="Delete account confirmation"
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder="DELETE MY ACCOUNT"
            className="glass-input w-full px-3 py-2 rounded-xl text-sm"
          />
          <button type="submit" disabled={deletePending || deleteConfirm !== "DELETE MY ACCOUNT"} className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-sm font-medium">
            {deletePending ? "Deleting..." : "Delete Account"}
          </button>
        </form>
      </GlassCard>
    </div>
  );
}
