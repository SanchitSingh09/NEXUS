"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";

export function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading } = useAuth();

  const isWorkspaceRoute = pathname === "/dashboard" || pathname.startsWith("/dashboard/");

  if (isWorkspaceRoute && !loading && user) {
    return <WorkspaceShell>{children}</WorkspaceShell>;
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
