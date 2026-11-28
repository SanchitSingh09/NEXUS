"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Search, Globe2, PlusCircle } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

type Problem = {
  id: string;
  title: string;
  description: string;
  geography?: string | null;
  urgency: string;
  status: string;
  domain?: { slug: string; name: string; icon?: string | null } | null;
  sdgs: Array<{ sdg: { number: number; name: string } }>;
};

type Domain = { slug: string; name: string };

export default function ProblemsPage() {
  const [search, setSearch] = useState("");
  const [domain, setDomain] = useState("");
  const [urgency, setUrgency] = useState("");
  const [status, setStatus] = useState("");
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [prevCursors, setPrevCursors] = useState<(string | undefined)[]>([]);

  const queryParams = new URLSearchParams({ limit: "12" });
  if (search.trim()) queryParams.set("text", search.trim());
  if (domain) queryParams.set("domain", domain);
  if (urgency) queryParams.set("urgency", urgency);
  if (status) queryParams.set("status", status);
  if (cursor) queryParams.set("cursor", cursor);

  const domains = useApiQuery<Domain[]>("/domains?limit=50");
  const problems = useApiQuery<Problem[]>(`/problems?${queryParams.toString()}`);

  const resetFilters = () => {
    setSearch("");
    setDomain("");
    setUrgency("");
    setStatus("");
    setCursor(undefined);
    setPrevCursors([]);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white">Societal Challenges</h1>
          <p className="text-slate-300 mt-1">
            Search and filter grounded field problems submitted by communities and institutions.
          </p>
        </div>
        <Link
          href="/problems/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors self-start"
        >
          <PlusCircle className="w-4 h-4" aria-hidden="true" />
          Submit Challenge
        </Link>
      </div>

      {/* Filters */}
      <GlassCard className="p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <label htmlFor="problem-search" className="sr-only">
              Search challenges
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" aria-hidden="true" />
            <input
              id="problem-search"
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCursor(undefined);
                setPrevCursors([]);
              }}
              placeholder="Search title, description, geography..."
              className="glass-input w-full pl-10 pr-3 py-2 rounded-xl text-sm"
            />
          </div>

          <div>
            <label htmlFor="filter-domain" className="sr-only">Filter by domain</label>
            <select
              id="filter-domain"
              value={domain}
              onChange={(e) => {
                setDomain(e.target.value);
                setCursor(undefined);
                setPrevCursors([]);
              }}
              className="glass-input w-full px-3 py-2 rounded-xl text-sm"
            >
              <option value="">All Domains</option>
              {domains.data?.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-urgency" className="sr-only">Filter by urgency</label>
            <select
              id="filter-urgency"
              value={urgency}
              onChange={(e) => {
                setUrgency(e.target.value);
                setCursor(undefined);
                setPrevCursors([]);
              }}
              className="glass-input w-full px-3 py-2 rounded-xl text-sm"
            >
              <option value="">All Urgencies</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-status" className="sr-only">Filter by status</label>
            <select
              id="filter-status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setCursor(undefined);
                setPrevCursors([]);
              }}
              className="glass-input w-full px-3 py-2 rounded-xl text-sm"
            >
              <option value="">All Statuses</option>
              <option value="submitted">Submitted</option>
              <option value="under_review">Under Review</option>
              <option value="matched">Matched</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>
        </div>
      </GlassCard>

      <StateView
        loading={problems.loading}
        error={problems.error}
        data={problems.data}
        isEmpty={problems.data?.length === 0}
        onRetry={problems.refetch}
        emptyAction={
          <button
            type="button"
            onClick={resetFilters}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium"
          >
            Clear Filters
          </button>
        }
      >
        {(items) => (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {items.map((p) => (
                <Link key={p.id} href={`/problems/${p.id}`} className="group block">
                  <GlassCard className="h-full flex flex-col justify-between hover:border-indigo-400/50 transition-colors">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <StatusBadge
                          label={p.urgency}
                          variant={p.urgency === "critical" ? "danger" : p.urgency === "high" ? "warning" : "neutral"}
                        />
                        <StatusBadge label={p.status.replace("_", " ")} variant="info" />
                      </div>
                      <h2 className="text-lg font-semibold text-white group-hover:text-indigo-300 transition-colors mb-2 line-clamp-2">
                        {p.title}
                      </h2>
                      <p className="text-sm text-slate-300 line-clamp-3">{p.description}</p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-700/50 space-y-2">
                      {p.domain && (
                        <div className="text-xs text-indigo-300 font-medium">
                          {p.domain.icon} {p.domain.name}
                        </div>
                      )}
                      {p.geography && (
                        <div className="flex items-center gap-1.5 text-xs text-slate-400">
                          <Globe2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{p.geography}</span>
                        </div>
                      )}
                    </div>
                  </GlassCard>
                </Link>
              ))}
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between pt-4">
              <p className="text-sm text-slate-400">
                {problems.pagination?.total !== undefined ? `${problems.pagination.total} total challenges` : ""}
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
                  disabled={!problems.pagination?.hasMore || !problems.pagination?.nextCursor}
                  onClick={() => {
                    setPrevCursors((prev) => [...prev, cursor]);
                    setCursor(problems.pagination?.nextCursor);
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
