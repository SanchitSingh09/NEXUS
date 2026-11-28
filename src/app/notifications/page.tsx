"use client";

import React from "react";
import { Bell, Check } from "lucide-react";
import { useApiQuery } from "@/hooks/useApi";
import { apiClient } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { useI18n } from "@/components/i18n/I18nProvider";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

type Notification = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  readAt?: string | null;
  createdAt: string;
};

export default function NotificationsPage() {
  const { t } = useI18n();
  const { user, showToast } = useAuth();
  const { data, loading, error, refetch } = useApiQuery<Notification[]>(
    user ? "/notifications?limit=30" : null
  );

  const markRead = async (id: string) => {
    await apiClient.patch(`/notifications/${id}`, {});
    showToast("Notification marked as read.", "info");
    refetch();
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <h1 className="text-3xl font-bold text-white flex items-center gap-2">
        <Bell className="w-7 h-7 text-indigo-300" aria-hidden="true" />
        {t("dash.notifications")}
      </h1>

      <StateView
        loading={loading}
        error={error}
        data={data}
        isEmpty={data?.length === 0}
        onRetry={refetch}
        emptyTitle={t("notif.emptyTitle")}
        emptyDescription={t("notif.emptyDesc")}
      >
        {(items) => (
          <div className="space-y-3">
            {items.map((n) => (
              <GlassCard key={n.id} className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <StatusBadge label={n.type} variant={n.readAt ? "neutral" : "info"} />
                    <span className="text-xs text-slate-400">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-sm text-slate-200">
                    {String(n.payload?.message || JSON.stringify(n.payload))}
                  </p>
                </div>
                {!n.readAt && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    aria-label="Mark as read"
                    className="p-2 rounded-lg border border-slate-600 text-slate-200 hover:bg-slate-800/60"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </GlassCard>
            ))}
          </div>
        )}
      </StateView>
    </div>
  );
}
