"use client";

import React from "react";
import Link from "next/link";
import { PlusCircle, FileText, UserCheck, Shield, Bell } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useApiQuery } from "@/hooks/useApi";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";
import { MatchInvitationsPanel } from "@/components/matches/MatchInvitationsPanel";

type Problem = { id: string; title: string; status: string; urgency: string };

export default function DashboardPage() {
  const { user, loading } = useAuth();
  const myProblems = useApiQuery<Problem[]>(user ? "/problems?mine=true&limit=5" : null);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12">
        <div className="glass-panel rounded-2xl p-8 animate-pulse h-40" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <GlassCard className="space-y-4">
          <h1 className="text-2xl font-bold text-white">Sign in Required</h1>
          <p className="text-sm text-slate-300">Please sign in to access your dashboard.</p>
          <Link href="/auth/login" className="inline-block px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium">
            Sign In
          </Link>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white">Welcome, {user.fullName}</h1>
          <div className="flex items-center gap-2 mt-1">
            <StatusBadge label={`Role: ${user.role}`} variant="info" />
            <StatusBadge
              label={user.emailVerified ? "Verified" : "Unverified Email"}
              variant={user.emailVerified ? "success" : "warning"}
            />
          </div>
        </div>
        <Link
          href="/problems/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
        >
          <PlusCircle className="w-4 h-4" aria-hidden="true" />
          Submit Challenge
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Link href="/my-problems" className="group block">
          <GlassCard className="h-full hover:border-indigo-400/50 transition-colors space-y-2">
            <FileText className="w-6 h-6 text-indigo-300" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-white group-hover:text-indigo-300">My Challenges</h2>
            <p className="text-sm text-slate-300">Manage societal challenges you have submitted.</p>
          </GlassCard>
        </Link>

        {(user.role === "researcher" || user.role === "expert") && (
          <Link href="/profile" className="group block">
            <GlassCard className="h-full hover:border-indigo-400/50 transition-colors space-y-2">
              <UserCheck className="w-6 h-6 text-emerald-300" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-white group-hover:text-indigo-300">My Profile Editor</h2>
              <p className="text-sm text-slate-300">Update your bio, availability, publications, and projects.</p>
            </GlassCard>
          </Link>
        )}

        <Link href="/notifications" className="group block">
          <GlassCard className="h-full hover:border-indigo-400/50 transition-colors space-y-2">
            <Bell className="w-6 h-6 text-cyan-300" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-white group-hover:text-indigo-300">Notifications</h2>
            <p className="text-sm text-slate-300">Check match invitations and system updates.</p>
          </GlassCard>
        </Link>

        {user.role === "admin" && (
          <Link href="/admin" className="group block">
            <GlassCard className="h-full hover:border-amber-400/50 transition-colors space-y-2 border-amber-500/30">
              <Shield className="w-6 h-6 text-amber-300" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-white group-hover:text-amber-200">Admin Console</h2>
              <p className="text-sm text-slate-300">Moderate challenges, manage users, and inspect audit logs.</p>
            </GlassCard>
          </Link>
        )}
      </div>

      {(user.role === "researcher" || user.role === "expert") && <MatchInvitationsPanel />}

      <GlassCard className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-white">Your Recent Submissions</h2>
          <Link href="/my-problems" className="text-sm text-indigo-300 hover:underline">
            View all
          </Link>
        </div>
        {myProblems.loading ? (
          <p className="text-sm text-slate-400">Loading your challenges...</p>
        ) : myProblems.data && myProblems.data.length > 0 ? (
          <div className="divide-y divide-slate-700/50">
            {myProblems.data.map((p) => (
              <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                <Link href={`/problems/${p.id}`} className="text-sm font-medium text-white hover:text-indigo-300">
                  {p.title}
                </Link>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge label={p.urgency} variant="neutral" />
                  <StatusBadge label={p.status.replace("_", " ")} variant="info" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-300">You have not submitted any challenges yet.</p>
        )}
      </GlassCard>
    </div>
  );
}
