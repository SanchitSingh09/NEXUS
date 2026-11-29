"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";

const PUBLIC_ONLY_PREFIXES = ["/auth", "/403"];

export function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading } = useAuth();

  const isPublicLanding = pathname === "/";
  const isAuthOrError = PUBLIC_ONLY_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  // All authenticated app routes (everything except public `/` landing & `/auth/*`) share one persistent WorkspaceShell
  if (!isPublicLanding && !isAuthOrError && user) {
    return <WorkspaceShell>{children}</WorkspaceShell>;
  }

  // Avoid flashing public navbar on protected workspace routes while auth initializes
  const isProtectedWorkspaceRoute =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/problems") ||
    pathname.startsWith("/drafts") ||
    pathname.startsWith("/privacy") ||
    pathname.startsWith("/my-problems") ||
    pathname.startsWith("/notifications") ||
    pathname.startsWith("/account-settings") ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/admin");

  if (loading && isProtectedWorkspaceRoute) {
    return (
      <div className="min-h-screen bg-[#060a14] flex items-center justify-center text-xs text-slate-400">
        Loading workspace…
      </div>
    );
  }

  return (
    <>
      <Navbar />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <Footer />
    </>
  );
}
