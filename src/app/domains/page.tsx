"use client";

import Link from "next/link";
import { useApiQuery } from "@/hooks/useApi";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

type Domain = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  _count?: { problems: number };
};

export default function DomainsPage() {
  const { data, loading, error, refetch } = useApiQuery<Domain[]>("/domains?limit=50");

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">Challenge Domains</h1>
        <p className="text-slate-300 mt-2">
          Explore the twelve core societal challenge domains supported on NEXUS Match.
        </p>
      </div>

      <StateView
        loading={loading}
        error={error}
        data={data}
        isEmpty={data?.length === 0}
        onRetry={refetch}
      >
        {(domains) => (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {domains.map((domain) => (
              <Link key={domain.id} href={`/domains/${domain.slug}`} className="group block">
                <GlassCard className="h-full hover:border-indigo-400/50 transition-colors">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <span className="text-3xl" aria-hidden="true">
                      {domain.icon || "🌐"}
                    </span>
                    <StatusBadge label={`${domain._count?.problems ?? 0} challenges`} variant="info" />
                  </div>
                  <h2 className="text-xl font-semibold text-white group-hover:text-indigo-300 transition-colors mb-2">
                    {domain.name}
                  </h2>
                  <p className="text-sm text-slate-300">{domain.description}</p>
                </GlassCard>
              </Link>
            ))}
          </div>
        )}
      </StateView>
    </div>
  );
}
