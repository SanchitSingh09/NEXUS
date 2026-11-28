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
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <Bell className="w-6 h-6 text-indigo-400" aria-hidden="true" />
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
          {t("dash.notifications")}
        </h1>
      </div>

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
