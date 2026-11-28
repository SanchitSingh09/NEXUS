"use client";

import React from "react";
import Link from "next/link";
import { Activity, CheckCircle2 } from "lucide-react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { GlassCard, StatusBadge } from "@/components/ui/GlassPrimitives";

export default function PublicStatusPage() {
  const { t } = useI18n();
  const journeys = [
    { name: "Web & CRUD API", slo: "99.5% monthly · p95 < 400 ms", status: t("status.operational") },
    { name: "Hybrid Collaborator Search", slo: "99.0% monthly · p95 < 800 ms", status: t("status.operational") },
    { name: "Problem Analysis & Extraction", slo: "98.0% success · p95 < 12 s", status: t("status.operational") },
    { name: "Match Pipeline & Explanations", slo: "97.0% success · Guardrails < 150 ms", status: t("status.operational") },
    { name: "Safety & Contestability Controls", slo: "0 canary leaks · 0 unconfirmed side effects", status: t("status.operational") },
  ];

  return (
    <div className="max-w-3xl mx-auto px-4 py-10 space-y-6 text-slate-100">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-white flex items-center gap-2">
          <Activity className="w-7 h-7 text-emerald-400" />
          {t("status.heading")}
        </h1>
        <p className="text-sm text-slate-300">
          {t("status.subheading")}
        </p>
      </div>

      <GlassCard className="p-5 space-y-3">
        {journeys.map((j) => (
          <div key={j.name} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-950/60">
            <div>
              <p className="text-sm font-semibold text-white">{j.name}</p>
              <p className="text-xs text-slate-400">{j.slo}</p>
            </div>
            <StatusBadge label={j.status} variant="success" />
          </div>
        ))}
      </GlassCard>

      <div className="flex items-center gap-4 text-xs text-slate-400">
        <span className="inline-flex items-center gap-1 text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {t("status.allOk")}
        </span>
        <Link href="/ai-transparency" className="text-indigo-300 hover:text-indigo-200 underline">
          {t("transparency.heading")}
        </Link>
      </div>
    </div>
  );
}
