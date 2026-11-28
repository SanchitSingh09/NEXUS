"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { apiClient } from "@/lib/api/client";

export type AuthUser = {
  id: string;
  email: string;
  fullName: string;
  role: "citizen" | "researcher" | "expert" | "admin";
  status: "active" | "suspended" | "pending_verification";
  emailVerified: boolean;
  avatarUrl?: string | null;
  researcherProfile?: { id: string; title?: string | null; department?: string | null; availability: string } | null;
  expertProfile?: { id: string; jobTitle?: string | null; industrySector?: string | null; availability: string } | null;
};

type Toast = { id: string; message: string; type: "success" | "error" | "info" };

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  logout: (allDevices?: boolean) => Promise<void>;
  showToast: (message: string, type?: Toast["type"]) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((message: string, type: Toast["type"] = "info") => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiClient.get<AuthUser>("/auth/me");
      setUser(res.data);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get<AuthUser>("/auth/me")
      .then((res) => {
        if (active) setUser(res.data);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const logout = useCallback(async (allDevices = false) => {
    try {
      await apiClient.post(`/auth/logout${allDevices ? "?all=true" : ""}`);
    } finally {
      setUser(null);
      showToast(allDevices ? "Signed out of all devices." : "Signed out.", "info");
    }
  }, [showToast]);

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser, logout, showToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`glass-panel-elevated rounded-xl px-4 py-3 text-sm font-medium shadow-lg border ${
              t.type === "success"
                ? "border-emerald-500/50 text-emerald-200"
                : t.type === "error"
                ? "border-rose-500/50 text-rose-200"
                : "border-indigo-500/50 text-slate-100"
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
