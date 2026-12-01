"use client";

import React from "react";
import Link from "next/link";
import {
  PlusCircle,
  FileText,
  UserCheck,
  Shield,
  Bell,
  Compass,
  Users,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  GraduationCap,
  Briefcase,
  Bot,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useApiQuery } from "@/hooks/useApi";
import { useI18n } from "@/components/i18n/I18nProvider";
import { localiseDomain, localiseUrgency } from "@/lib/i18n/domain-labels";
import { StatusBadge } from "@/components/ui/GlassPrimitives";
import { MatchInvitationsPanel } from "@/components/matches/MatchInvitationsPanel";
import { TeamInvitationsPanel } from "@/components/teams/TeamInvitationsPanel";

type Problem = {
  id: string;
  title: string;
  description: string;
  status: string;
  urgency: string;
  updatedAt?: string;
  domain?: { slug: string; name: string } | null;
};

type InvitationItem = {
  id: string;
  status: string;
  problem: {
    id: string;
    title: string;
    description: string;
    urgency: string;
    domain?: { slug: string; name: string } | null;
  };
  rationale?: {
    fit_summary?: string;
    claims?: Array<{ text: string }>;
  } | null;
};

type TeamItem = {
  id: string;
  name: string;
  status: string;
  problem?: { id: string; title: string } | null;
  members: Array<{ id: string; role: string }>;
};

type NotificationItem = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  readAt?: string | null;
  createdAt: string;
};

type ResearcherSummary = {
  id: string;
  title?: string | null;
  department?: string | null;
  availability: string;
  user: { fullName: string };
  institution?: { name: string } | null;
};

type ExpertSummary = {
  id: string;
  jobTitle?: string | null;
  industrySector?: string | null;
  availability: string;
  user: { fullName: string };
  institution?: { name: string } | null;
};

const ROLE_LABELS: Record<string, string> = {
  citizen: "Challenge Contributor",
  researcher: "Academic Researcher",
  expert: "Industry & Domain Expert",
  admin: "Platform Administrator",
};

export default function DashboardPage() {
  const { t } = useI18n();
  const { user, loading } = useAuth();

  const isSpecialist = user?.role === "researcher" || user?.role === "expert";
  const myProblems = useApiQuery<Problem[]>(user ? "/problems?mine=true&limit=20" : null);
  const publicProblems = useApiQuery<Problem[]>(user && isSpecialist ? "/problems?limit=6" : null);
  const invitations = useApiQuery<{ items: InvitationItem[] }>(
    user && (isSpecialist || user.role === "admin") ? "/matches/invitations" : null
  );
  const teams = useApiQuery<TeamItem[]>(user ? "/teams" : null);
  const notifications = useApiQuery<NotificationItem[]>(user ? "/notifications?limit=15" : null);
  const researchers = useApiQuery<ResearcherSummary[]>(user && !isSpecialist ? "/researchers?limit=3" : null);
  const experts = useApiQuery<ExpertSummary[]>(user && !isSpecialist ? "/experts?limit=3" : null);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12 space-y-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 animate-pulse h-32" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 animate-pulse h-24" />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-8 space-y-4">
          <h1 className="text-2xl font-bold text-white">{t("dash.signInRequired")}</h1>
          <p className="text-sm text-slate-300">{t("dash.signInRequiredDesc")}</p>
          <Link
            href="/auth/login?callbackUrl=/dashboard"
            className="inline-flex items-center justify-center h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors"
          >
            {t("nav.signin")}
          </Link>
        </div>
      </div>
    );
  }

  const firstName = user.fullName.split(" ")[0] || user.fullName;
  const submittedProblems = (myProblems.data ?? []).filter((p) => p.status !== "draft");
  const draftProblems = (myProblems.data ?? []).filter((p) => p.status === "draft");
  const submittedCount = submittedProblems.length;
  const draftCount = draftProblems.length;
  const invitationList = invitations.data?.items ?? [];
  const pendingInvites = invitationList.filter((i) => i.status === "suggested").length;
  const activeTeams = teams.data ?? [];
  const unreadNotifs = (notifications.data ?? []).filter((n) => !n.readAt).length;

  // Real-field onboarding checklist (never fabricated percentages)
  const onboardingSteps = [
    {
      label: "Verify your email address",
      done: user.emailVerified,
      href: "/account-settings",
    },
    ...(user.role === "researcher"
      ? [
          {
            label: "Complete your academic title & research profile",
            done: Boolean(user.researcherProfile?.title),
            href: "/profile",
          },
        ]
      : user.role === "expert"
      ? [
          {
            label: "Complete your industry role & expertise profile",
            done: Boolean(user.expertProfile?.jobTitle),
            href: "/profile",
          },
        ]
      : [
          {
            label: "Submit your first societal challenge",
            done: submittedCount > 0,
            href: "/problems/new",
          },
        ]),
  ];
  const needsOnboarding = onboardingSteps.some((s) => !s.done);

  const primaryAction =
    user.role === "researcher"
      ? { label: "Explore Research Opportunities", href: "/problems", icon: Compass }
      : user.role === "expert"
      ? { label: "Find Relevant Challenges", href: "/problems", icon: Compass }
      : { label: "Submit a Challenge", href: "/problems/new", icon: PlusCircle };
  const PrimaryIcon = primaryAction.icon;

  const specialistFocus =
    user.researcherProfile?.department ||
    user.researcherProfile?.title ||
    user.expertProfile?.industrySector ||
    user.expertProfile?.jobTitle ||
    null;

  const myTopDomain =
    submittedProblems.find((p) => p.domain)?.domain?.name ??
    myProblems.data?.find((p) => p.domain)?.domain?.name ??
    null;

  return (
    <div className="space-y-6">
      {/* 1. Welcome Banner */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={ROLE_LABELS[user.role] ?? user.role} variant="info" />
            <StatusBadge
              label={user.emailVerified ? t("dash.verified") : t("dash.unverified")}
              variant={user.emailVerified ? "success" : "warning"}
            />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Discover relevant challenges, connect with expertise, and explore new opportunities for collaboration.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href={primaryAction.href}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <PrimaryIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
            {primaryAction.label}
          </Link>
          {isSpecialist && (
            <Link
              href="/profile"
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-slate-700 bg-slate-950/60 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap"
            >
              Update Profile
            </Link>
          )}
        </div>
      </section>

      {/* 2. Genuine Account Overview Stats */}
      <section aria-label="Account overview statistics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          href="/my-problems"
          className="rounded-xl border border-slate-800 bg-slate-900/60 hover:border-slate-700 p-4 transition-colors group"
        >
          <div className="flex items-center justify-between gap-1">
            <p className="text-xs text-slate-400">Challenges Submitted</p>
            {draftCount > 0 && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 shrink-0">
                +{draftCount} {draftCount === 1 ? "draft" : "drafts"}
              </span>
            )}
          </div>
          <p className="text-2xl font-bold text-white mt-1 tabular-nums">{submittedCount}</p>
        </Link>

        {isSpecialist ? (
          <a
            href="#collaboration-workspace"
            className="rounded-xl border border-slate-800 bg-slate-900/60 hover:border-slate-700 p-4 transition-colors"
          >
            <p className="text-xs text-slate-400">Pending Invitations</p>
            <p className="text-2xl font-bold text-white mt-1 tabular-nums">{pendingInvites}</p>
          </a>
        ) : (
          <Link
            href="/researchers"
            className="rounded-xl border border-slate-800 bg-slate-900/60 hover:border-slate-700 p-4 transition-colors"
          >
            <p className="text-xs text-slate-400">Discover Experts</p>
            <p className="text-sm font-semibold text-indigo-300 mt-2 inline-flex items-center gap-1">
              Browse directory <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </p>
          </Link>
        )}

        <a
          href="#collaboration-workspace"
          className="rounded-xl border border-slate-800 bg-slate-900/60 hover:border-slate-700 p-4 transition-colors"
        >
          <p className="text-xs text-slate-400">Active Collaborations</p>
          <p className="text-2xl font-bold text-white mt-1 tabular-nums">{activeTeams.length}</p>
        </a>

        <Link
          href="/notifications"
          className="rounded-xl border border-slate-800 bg-slate-900/60 hover:border-slate-700 p-4 transition-colors"
        >
          <p className="text-xs text-slate-400">Unread Notifications</p>
          <p className="text-2xl font-bold text-white mt-1 tabular-nums">{unreadNotifs}</p>
        </Link>
      </section>

      {/* 3. Onboarding Guidance (shown only when real steps remain) */}
      {needsOnboarding && (
        <section className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Getting Started</h2>
            <span className="text-xs text-indigo-300">Complete your setup to improve discovery</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {onboardingSteps.map((step) => (
              <Link
                key={step.label}
                href={step.href}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs hover:border-slate-700 transition-colors"
              >
                <span className="flex items-center gap-2.5 text-slate-200">
                  {step.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                  )}
                  <span className={step.done ? "line-through text-slate-400" : ""}>{step.label}</span>
                </span>
                {!step.done && <ArrowRight className="w-3.5 h-3.5 text-indigo-300 shrink-0" aria-hidden="true" />}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Main Column */}
        <div className="lg:col-span-8 space-y-6">
          {/* 4. Recommended for You */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                <h2 className="text-lg font-semibold text-white">Recommended for You</h2>
              </div>
              <Link href="/problems" className="text-xs font-medium text-indigo-300 hover:text-indigo-200">
                Explore all →
              </Link>
            </div>

            {isSpecialist ? (
              invitationList.length > 0 ? (
                <div className="space-y-3">
                  {invitationList.slice(0, 3).map((inv) => (
                    <div
                      key={inv.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <Link
                          href={`/problems/${inv.problem.id}`}
                          className="text-sm font-semibold text-white hover:text-indigo-300"
                        >
                          {inv.problem.title}
                        </Link>
                        <StatusBadge label={localiseUrgency(inv.problem.urgency, t)} variant="info" />
                      </div>
                      <p className="text-xs text-slate-300 line-clamp-2">{inv.problem.description}</p>
                      <p className="text-xs text-indigo-300">
                        {inv.rationale?.fit_summary ||
                          (specialistFocus
                            ? `Matched to your profile (${specialistFocus}).`
                            : "Matched to your expertise profile.")}
                      </p>
                    </div>
                  ))}
                </div>
              ) : publicProblems.data && publicProblems.data.length > 0 ? (
                <div className="space-y-3">
                  {publicProblems.data.slice(0, 3).map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <Link
                          href={`/problems/${p.id}`}
                          className="text-sm font-semibold text-white hover:text-indigo-300"
                        >
                          {p.title}
                        </Link>
                        {p.domain && (
                          <StatusBadge label={localiseDomain(p.domain.slug, p.domain.name, t)} variant="neutral" />
                        )}
                      </div>
                      <p className="text-xs text-slate-300 line-clamp-2">{p.description}</p>
                      <p className="text-xs text-slate-400">
                        {specialistFocus
                          ? `Open challenge relevant to ${specialistFocus} collaborators.`
                          : "Complete your research profile and skills to receive personalised match invitations."}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-200">No recommendations yet</p>
                  <p className="text-xs text-slate-400">
                    Complete your profile and research interests to discover relevant opportunities.
                  </p>
                  <Link href="/profile" className="inline-block text-xs font-semibold text-indigo-300 hover:underline pt-1">
                    Complete Profile →
                  </Link>
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(researchers.data ?? []).slice(0, 2).map((r) => (
                  <Link
                    key={r.id}
                    href={`/researchers/${r.id}`}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 hover:border-slate-700 p-4 space-y-1.5 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-indigo-300 inline-flex items-center gap-1">
                        <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
                        Researcher
                      </span>
                      <StatusBadge label={r.availability} variant={r.availability === "open" ? "success" : "neutral"} />
                    </div>
                    <p className="text-sm font-semibold text-white">{r.user.fullName}</p>
                    <p className="text-xs text-slate-400 truncate">
                      {r.title || r.department || r.institution?.name || "Academic Researcher"}
                    </p>
                    <p className="text-[11px] text-slate-500 pt-1">
                      {myTopDomain
                        ? `Available for challenges in ${myTopDomain} and related domains.`
                        : "Available for collaborative societal challenges."}
                    </p>
                  </Link>
                ))}
                {(experts.data ?? []).slice(0, 2).map((e) => (
                  <Link
                    key={e.id}
                    href={`/experts/${e.id}`}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 hover:border-slate-700 p-4 space-y-1.5 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-cyan-300 inline-flex items-center gap-1">
                        <Briefcase className="w-3.5 h-3.5" aria-hidden="true" />
                        Industry Expert
                      </span>
                      <StatusBadge label={e.availability} variant={e.availability === "open" ? "success" : "neutral"} />
                    </div>
                    <p className="text-sm font-semibold text-white">{e.user.fullName}</p>
                    <p className="text-xs text-slate-400 truncate">
                      {e.jobTitle || e.industrySector || e.institution?.name || "Industry Practitioner"}
                    </p>
                    <p className="text-[11px] text-slate-500 pt-1">
                      {myTopDomain
                        ? `Practitioner available for ${myTopDomain} partnerships.`
                        : "Available for applied field collaboration."}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* 5. My Challenges / Active Work */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                <h2 className="text-lg font-semibold text-white">
                  {isSpecialist ? "My Submitted & Tracked Work" : "My Challenges"}
                </h2>
              </div>
              <Link href="/my-problems" className="text-xs font-medium text-indigo-300 hover:text-indigo-200">
                See all →
              </Link>
            </div>

            {myProblems.loading ? (
              <p className="text-xs text-slate-400">Loading your challenges…</p>
            ) : submittedProblems.length > 0 ? (
              <div className="divide-y divide-slate-800">
                {submittedProblems.slice(0, 5).map((p) => (
                  <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/problems/${p.id}`}
                        className="text-sm font-medium text-white hover:text-indigo-300 truncate block"
                      >
                        {p.title}
                      </Link>
                      <p className="text-xs text-slate-400">
                        {p.domain ? localiseDomain(p.domain.slug, p.domain.name, t) : "General"}
                        {p.updatedAt ? ` · Updated ${new Date(p.updatedAt).toLocaleDateString()}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge label={localiseUrgency(p.urgency, t)} variant="neutral" />
                      <StatusBadge label={p.status.replace("_", " ")} variant="info" />
                    </div>
                  </div>
                ))}
                {draftCount > 0 && (
                  <div className="pt-3 flex items-center justify-between text-xs text-slate-400">
                    <span>You have {draftCount} saved {draftCount === 1 ? "draft" : "drafts"} in progress.</span>
                    <Link href="/drafts" className="text-indigo-400 hover:text-indigo-300 font-medium inline-flex items-center gap-1">
                      Open Drafts ({draftCount}) →
                    </Link>
                  </div>
                )}
              </div>
            ) : draftCount > 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center space-y-2">
                <p className="text-sm font-medium text-slate-200">Drafts pending submission</p>
                <p className="text-xs text-slate-400">
                  You have {draftCount} saved {draftCount === 1 ? "draft" : "drafts"} waiting to be finalized and submitted.
                </p>
                <Link
                  href="/drafts"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:underline pt-1"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  Review &amp; Submit Drafts ({draftCount})
                </Link>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center space-y-2">
                <p className="text-sm font-medium text-slate-200">No challenges yet</p>
                <p className="text-xs text-slate-400">
                  You haven&apos;t submitted any challenges yet. Start by bringing a real-world problem to the NEXUS Match community.
                </p>
                <Link
                  href="/problems/new"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:underline pt-1"
                >
                  <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  Submit a Challenge
                </Link>
              </div>
            )}
          </section>

          {/* 6. Collaboration Workspace */}
          <section id="collaboration-workspace" className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                <h2 className="text-lg font-semibold text-white">Collaboration Workspace</h2>
              </div>
              <Link href="/assistant" className="text-xs font-medium text-indigo-300 hover:text-indigo-200">
                Open Match Assistant →
              </Link>
            </div>

            {isSpecialist && (
              <>
                <MatchInvitationsPanel />
                <TeamInvitationsPanel />
              </>
            )}

            {activeTeams.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeTeams.slice(0, 4).map((team) => (
                  <Link
                    key={team.id}
                    href={team.problem ? `/problems/${team.problem.id}` : "/problems"}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 hover:border-slate-700 p-4 space-y-1.5 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white truncate">{team.name}</span>
                      <StatusBadge label={team.status} variant="info" />
                    </div>
                    {team.problem && (
                      <p className="text-xs text-slate-400 truncate">{team.problem.title}</p>
                    )}
                    <p className="text-[11px] text-slate-500">{team.members.length} team members</p>
                  </Link>
                ))}
              </div>
            ) : !isSpecialist || invitationList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center space-y-2">
                <p className="text-sm font-medium text-slate-200">No active collaborations yet</p>
                <p className="text-xs text-slate-400">
                  Discover people and organisations working on challenges related to your interests.
                </p>
                <Link href="/problems" className="inline-block text-xs font-semibold text-indigo-300 hover:underline pt-1">
                  Explore Challenges →
                </Link>
              </div>
            ) : null}
          </section>
        </div>

        {/* Right Secondary Column: Quick Actions + Recent Activity */}
        <div className="lg:col-span-4 space-y-6">
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Quick Actions</h2>
            <div className="space-y-2">
              <Link
                href="/problems/new"
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-800 bg-slate-950/60 hover:border-indigo-500/40 text-xs font-medium text-slate-200 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <PlusCircle className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                  Submit a New Challenge
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              </Link>
              <Link
                href="/assistant"
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-800 bg-slate-950/60 hover:border-indigo-500/40 text-xs font-medium text-slate-200 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Bot className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                  Match Assistant
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              </Link>
              {isSpecialist && (
                <Link
                  href="/profile"
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-800 bg-slate-950/60 hover:border-indigo-500/40 text-xs font-medium text-slate-200 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    Update Profile &amp; Skills
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                </Link>
              )}
              {user.role === "admin" && (
                <Link
                  href="/admin"
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-amber-500/30 bg-amber-950/30 hover:bg-amber-950/50 text-xs font-medium text-amber-200 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-amber-300" aria-hidden="true" />
                    Admin Console
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                </Link>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">Recent Activity</h2>
              </div>
              <Link href="/notifications" className="text-xs text-indigo-300 hover:underline">
                All
              </Link>
            </div>

            {notifications.loading ? (
              <p className="text-xs text-slate-400">Loading activity…</p>
            ) : notifications.data && notifications.data.length > 0 ? (
              <div className="space-y-3">
                {notifications.data.slice(0, 6).map((n) => (
                  <div key={n.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-indigo-300">{n.type}</span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(n.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">
                      {String(n.payload?.message || "Platform activity update")}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center space-y-1.5">
                <Bell className="w-5 h-5 text-slate-500 mx-auto" aria-hidden="true" />
                <p className="text-xs font-medium text-slate-300">No recent activity</p>
                <p className="text-[11px] text-slate-500">
                  Challenge updates, match invitations, and collaboration events will appear here.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
