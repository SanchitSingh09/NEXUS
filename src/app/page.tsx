"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Globe2, Microscope, Briefcase, Building2, FileText } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

type PlatformStats = {
  problems: number;
  researchers: number;
  experts: number;
  institutions: number;
  domains: number;
  publications: number;
};

type DomainItem = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  _count?: { problems: number };
};

type ProblemItem = {
  id: string;
  title: string;
  description: string;
  geography?: string | null;
  urgency: string;
  status: string;
  domain?: { slug: string; name: string; icon?: string | null } | null;
};

export default function HomePage() {
  const stats = useApiQuery<PlatformStats>("/stats");
  const domains = useApiQuery<DomainItem[]>("/domains?limit=6");
  const problems = useApiQuery<ProblemItem[]>("/problems?limit=3");

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-16">
      {/* Hero */}
      <section className="glass-panel-elevated rounded-3xl p-8 sm:p-12 lg:p-16 relative overflow-hidden">
        <div className="max-w-3xl space-y-6">
          <StatusBadge label="University–Industry Collaboration Platform" variant="info" />
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
            Connecting Real-World Societal Challenges with Research &amp; Industry Expertise
          </h1>
          <p className="text-base sm:text-lg text-slate-200 leading-relaxed">
            NEXUS Match crowdsources grounded field challenges from communities, hospitals, municipalities, and NGOs, linking them with vetted academic researchers and industry practitioners.
          </p>
          <div className="flex flex-wrap gap-4 pt-2">
            <Link
              href="/problems"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition-colors"
            >
              Explore Challenges
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/problems/new"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-slate-500/60 hover:bg-slate-800/70 text-slate-100 font-medium transition-colors"
            >
              Submit a Challenge
            </Link>
          </div>
        </div>
      </section>

      {/* Live Stats */}
      <section aria-label="Platform statistics">
        <StateView
          loading={stats.loading}
          error={stats.error}
          data={stats.data}
          onRetry={stats.refetch}
          skeletonCount={3}
        >
          {(s) => (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              {[
                { label: "Societal Challenges", value: s.problems, icon: FileText },
                { label: "Academic Researchers", value: s.researchers, icon: Microscope },
                { label: "Industry Experts", value: s.experts, icon: Briefcase },
                { label: "Partner Institutions", value: s.institutions, icon: Building2 },
              ].map((item) => (
                <GlassCard key={item.label} className="flex items-center gap-4">
                  <div className="p-3 rounded-xl bg-indigo-600/20 border border-indigo-400/30 text-indigo-300">
                    <item.icon className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-2xl sm:text-3xl font-bold text-white">{item.value}</div>
                    <div className="text-xs sm:text-sm text-slate-300">{item.label}</div>
                  </div>
                </GlassCard>
              ))}
            </div>
          )}
        </StateView>
      </section>

      {/* Domains Preview */}
      <section aria-labelledby="domains-heading" className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 id="domains-heading" className="text-2xl font-bold text-white">
              Challenge Domains
            </h2>
            <p className="text-sm text-slate-300 mt-1">
              Browse societal challenges organised by UN SDG-aligned focus areas.
            </p>
          </div>
          <Link
            href="/domains"
            className="text-sm font-medium text-indigo-300 hover:text-indigo-200 inline-flex items-center gap-1"
          >
            View all domains <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        <StateView
          loading={domains.loading}
          error={domains.error}
          data={domains.data}
          isEmpty={domains.data?.length === 0}
          onRetry={domains.refetch}
        >
          {(items) => (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {items.map((domain) => (
                <Link key={domain.id} href={`/domains/${domain.slug}`} className="group block">
                  <GlassCard className="h-full hover:border-indigo-400/50 transition-colors">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <span className="text-2xl" aria-hidden="true">
                        {domain.icon || "🌐"}
                      </span>
                      <StatusBadge label={`${domain._count?.problems ?? 0} problems`} variant="info" />
                    </div>
                    <h3 className="text-lg font-semibold text-white group-hover:text-indigo-300 transition-colors mb-2">
                      {domain.name}
                    </h3>
                    <p className="text-sm text-slate-300 line-clamp-2">{domain.description}</p>
                  </GlassCard>
                </Link>
              ))}
            </div>
          )}
        </StateView>
      </section>

      {/* Recent Problems */}
      <section aria-labelledby="recent-problems-heading" className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 id="recent-problems-heading" className="text-2xl font-bold text-white">
              Recent Field Challenges
            </h2>
            <p className="text-sm text-slate-300 mt-1">
              Real submissions seeking research and implementation partners.
            </p>
          </div>
          <Link
            href="/problems"
            className="text-sm font-medium text-indigo-300 hover:text-indigo-200 inline-flex items-center gap-1"
          >
            All problems <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        <StateView
          loading={problems.loading}
          error={problems.error}
          data={problems.data}
          isEmpty={problems.data?.length === 0}
          onRetry={problems.refetch}
          skeletonCount={3}
        >
          {(items) => (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {items.map((p) => (
                <Link key={p.id} href={`/problems/${p.id}`} className="group block">
                  <GlassCard className="h-full flex flex-col justify-between hover:border-indigo-400/50 transition-colors">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <StatusBadge
                          label={p.urgency}
                          variant={p.urgency === "critical" ? "danger" : p.urgency === "high" ? "warning" : "neutral"}
                        />
                        {p.domain && (
                          <span className="text-xs text-slate-300">{p.domain.name}</span>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-white group-hover:text-indigo-300 transition-colors mb-2 line-clamp-2">
                        {p.title}
                      </h3>
                      <p className="text-sm text-slate-300 line-clamp-3">{p.description}</p>
                    </div>
                    {p.geography && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-4 pt-3 border-t border-slate-700/50">
                        <Globe2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{p.geography}</span>
                      </div>
                    )}
                  </GlassCard>
                </Link>
              ))}
            </div>
          )}
        </StateView>
      </section>
    </div>
  );
}
