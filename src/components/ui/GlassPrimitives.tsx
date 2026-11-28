"use client";

import React from "react";
import { AlertCircle, RefreshCw, Inbox } from "lucide-react";
import { useI18n } from "@/components/i18n/I18nProvider";

export function GlassCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`glass-panel rounded-2xl p-6 ${className}`}>{children}</div>
  );
}

export function StatusBadge({
  label,
  variant = "neutral",
}: {
  label: string;
  variant?: "neutral" | "success" | "warning" | "danger" | "info";
}) {
  const styles: Record<string, string> = {
    neutral: "bg-slate-800/90 text-slate-200 border-slate-600/50",
    success: "bg-emerald-950/90 text-emerald-200 border-emerald-500/40",
    warning: "bg-amber-950/90 text-amber-200 border-amber-500/40",
    danger: "bg-rose-950/90 text-rose-200 border-rose-500/40",
    info: "bg-indigo-950/90 text-indigo-200 border-indigo-500/40",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles[variant]}`}
    >
      {label}
    </span>
  );
}

export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="glass-panel rounded-2xl p-6 animate-pulse space-y-4">
          <div className="h-5 w-2/3 bg-slate-700/60 rounded" />
          <div className="h-4 w-full bg-slate-700/40 rounded" />
          <div className="h-4 w-5/6 bg-slate-700/40 rounded" />
          <div className="flex gap-2 pt-2">
            <div className="h-6 w-16 bg-slate-700/50 rounded-full" />
            <div className="h-6 w-20 bg-slate-700/50 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function StateView<T>({
  loading,
  error,
  data,
  isEmpty,
  onRetry,
  emptyTitle,
  emptyDescription,
  emptyAction,
  skeletonCount = 6,
  children,
}: {
  loading: boolean;
  error: { message: string; requestId?: string } | null;
  data: T | null;
  isEmpty?: boolean;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  skeletonCount?: number;
  children: (data: T) => React.ReactNode;
}) {
  const { t } = useI18n();
  if (loading && !data) {
    return <SkeletonGrid count={skeletonCount} />;
  }

  if (error) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-center max-w-lg mx-auto" role="alert">
        <AlertCircle className="w-10 h-10 text-rose-400 mx-auto mb-3" aria-hidden="true" />
        <h2 className="text-lg font-semibold text-slate-100 mb-2">{t("state.unableToLoad")}</h2>
        <p className="text-sm text-slate-300 mb-4">{error.message}</p>
        {error.requestId && (
          <p className="text-xs text-slate-400 font-mono mb-4">
            {t("state.requestId", { id: error.requestId })}
          </p>
        )}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            {t("common.retry")}
          </button>
        )}
      </div>
    );
  }

  if (!data || isEmpty) {
    return (
      <div className="glass-panel rounded-2xl p-10 text-center max-w-lg mx-auto">
        <Inbox className="w-10 h-10 text-slate-400 mx-auto mb-3" aria-hidden="true" />
        <h2 className="text-lg font-semibold text-slate-100 mb-2">{emptyTitle ?? t("common.noResults")}</h2>
        <p className="text-sm text-slate-300 mb-5">{emptyDescription ?? t("state.emptyDesc")}</p>
        {emptyAction}
      </div>
    );
  }

  return <>{children(data)}</>;
}
