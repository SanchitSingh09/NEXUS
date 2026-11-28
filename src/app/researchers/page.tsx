"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Search, Building2, BookOpen } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { useAuth } from "@/components/auth/AuthProvider";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

const FindCollaboratorsPanel = dynamic(
  () => import("@/components/search/FindCollaboratorsPanel").then((m) => m.FindCollaboratorsPanel),
  { ssr: false }
);

type ResearcherItem = {
  id: string;
  title?: string | null;
  department?: string | null;
  bio?: string | null;
  hIndex?: number | null;
  availability: string;
  researchAreas: string[];
  user: { id: string; fullName: string };
  institution?: { name: string; country: string } | null;
  skills: Array<{ id: string; name: string; level: number }>;
  _count?: { publications: number };
};

export default function ResearchersPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [availability, setAvailability] = useState("");
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [prevCursors, setPrevCursors] = useState<(string | undefined)[]>([]);

  const params = new URLSearchParams({ limit: "12" });
  if (search.trim()) params.set("search", search.trim());
  if (availability) params.set("availability", availability);
  if (cursor) params.set("cursor", cursor);

  const { data, pagination, loading, error, refetch } = useApiQuery<ResearcherItem[]>(
    `/researchers?${params.toString()}`
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">Academic Researchers</h1>
        <p className="text-slate-300 mt-1">
          Browse faculty and research fellows across partner universities and institutes.
        </p>
      </div>

      {user && <FindCollaboratorsPanel defaultProfileType="researcher" />}

      <GlassCard className="p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 relative">
            <label htmlFor="researcher-search" className="sr-only">Search researchers</label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" aria-hidden="true" />
            <input
              id="researcher-search"
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCursor(undefined);
                setPrevCursors([]);
              }}
              placeholder="Search by name, department, or research topic..."
              className="glass-input w-full pl-10 pr-3 py-2 rounded-xl text-sm"
            />
          </div>
          <div>
            <label htmlFor="researcher-availability" className="sr-only">Availability</label>
            <select
              id="researcher-availability"
              value={availability}
              onChange={(e) => {
                setAvailability(e.target.value);
                setCursor(undefined);
                setPrevCursors([]);
              }}
              className="glass-input w-full px-3 py-2 rounded-xl text-sm"
            >
              <option value="">All Availability</option>
              <option value="open">Open</option>
              <option value="limited">Limited</option>
              <option value="closed">Closed</option>
            </select>
          </div>
        </div>
      </GlassCard>

      <StateView
        loading={loading}
        error={error}
        data={data}
        isEmpty={data?.length === 0}
        onRetry={refetch}
      >
        {(items) => (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {items.map((r) => (
                <Link key={r.id} href={`/researchers/${r.id}`} className="group block">
                  <GlassCard className="h-full flex flex-col justify-between hover:border-indigo-400/50 transition-colors">
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <StatusBadge
                          label={r.availability}
                          variant={r.availability === "open" ? "success" : r.availability === "limited" ? "warning" : "neutral"}
                        />
                        {r.hIndex !== null && r.hIndex !== undefined && (
                          <span className="text-xs text-slate-300 font-mono">h-index: {r.hIndex}</span>
                        )}
                      </div>
                      <h2 className="text-lg font-semibold text-white group-hover:text-indigo-300 transition-colors">
                        {r.user.fullName}
                      </h2>
                      <p className="text-xs text-indigo-300 mb-2">
                        {r.title} {r.department ? `• ${r.department}` : ""}
                      </p>
                      <p className="text-sm text-slate-300 line-clamp-3 mb-3">{r.bio}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {r.skills.slice(0, 3).map((s) => (
                          <StatusBadge key={s.id} label={s.name} variant="neutral" />
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-700/50 flex items-center justify-between text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1 truncate">
                        <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{r.institution?.name || "Independent"}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        {r._count?.publications ?? 0} pubs
                      </span>
                    </div>
                  </GlassCard>
                </Link>
              ))}
            </div>

            <div className="flex items-center justify-between pt-4">
              <p className="text-sm text-slate-400">
                {pagination?.total !== undefined ? `${pagination.total} researchers` : ""}
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={prevCursors.length === 0}
                  onClick={() => {
                    const copy = [...prevCursors];
                    const last = copy.pop();
                    setPrevCursors(copy);
                    setCursor(last);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-600 text-sm text-slate-200 disabled:opacity-40 hover:bg-slate-800/60"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!pagination?.hasMore || !pagination?.nextCursor}
                  onClick={() => {
                    setPrevCursors((prev) => [...prev, cursor]);
                    setCursor(pagination?.nextCursor);
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-sm text-white disabled:opacity-40 hover:bg-indigo-500"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </StateView>
    </div>
  );
}
