"use client";

import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { useI18n } from "@/components/i18n/I18nProvider";

export default function ForbiddenPage() {
  const { t } = useI18n();
  return (
    <div className="max-w-xl mx-auto px-4 py-24 text-center">
      <div className="glass-panel rounded-2xl p-10">
        <ShieldAlert className="w-12 h-12 text-amber-400 mx-auto mb-3" aria-hidden="true" />
        <p className="text-sm font-semibold uppercase tracking-widest text-amber-300 mb-2">
          {t("forbidden.code")}
        </p>
        <h1 className="text-3xl font-bold text-white mb-3">{t("forbidden.title")}</h1>
        <p className="text-slate-300 text-sm mb-6">
          {t("forbidden.desc")}
        </p>
        <div className="flex justify-center gap-3">
          <Link
            href="/dashboard"
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors"
          >
            {t("forbidden.goDashboard")}
          </Link>
          <Link
            href="/"
            className="px-5 py-2.5 rounded-xl border border-slate-600 text-slate-200 hover:bg-slate-800/60 text-sm font-medium transition-colors"
          >
            {t("forbidden.home")}
          </Link>
        </div>
      </div>
    </div>
  );
}
