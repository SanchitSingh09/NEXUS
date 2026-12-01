"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, Bell, Shield, LogOut, User, PlusCircle } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";
import { useI18n } from "@/components/i18n/I18nProvider";

export function Navbar() {
  const { user, loading, logout } = useAuth();
  const { t, locale } = useI18n();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  const navLinks =
    locale === "en"
      ? [
          { href: "/", label: "Home" },
          { href: "/problems", label: "Challenges" },
          { href: "/#how-it-works", label: "How It Works" },
          { href: "/researchers", label: "Researchers" },
          { href: "/experts", label: "Industry" },
          { href: "/ai-transparency", label: "About" },
        ]
      : [
          { href: "/", label: "Home" },
          { href: "/problems", label: t("nav.problems") },
          { href: "/#how-it-works", label: "How It Works" },
          { href: "/researchers", label: t("nav.researchers") },
          { href: "/experts", label: t("nav.experts") },
          { href: "/ai-transparency", label: "About" },
        ];

  const handleLogout = async () => {
    await logout(false);
    setMobileOpen(false);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/";
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070b14]/95 backdrop-blur-md">
      <nav
        aria-label="Primary navigation"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4"
      >
        {/* Left: Brand Identity */}
        <Link
          href="/"
          className="flex items-center gap-2.5 text-base font-bold tracking-tight text-white hover:text-indigo-300 transition-colors whitespace-nowrap shrink-0"
        >
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white text-sm font-extrabold">
            N
          </span>
          <span className="whitespace-nowrap">NEXUS Match</span>
        </Link>

        {/* Centre: Main Navigation Links */}
        <div className="hidden xl:flex items-center justify-center gap-1 shrink-0">
          {navLinks.map((link) => {
            const active =
              link.href === "/"
                ? pathname === "/"
                : !link.href.includes("#") && (pathname === link.href || pathname.startsWith(`${link.href}/`));
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? "bg-indigo-600/20 text-indigo-200 border border-indigo-500/30"
                    : "text-slate-300 hover:text-white hover:bg-slate-800/60"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>

        {/* Right: Language Selector + Auth Actions */}
        <div className="hidden xl:flex items-center gap-2.5 shrink-0">
          <LanguageSwitcher />
          {loading ? (
            <div
              aria-hidden="true"
              className="h-9 w-44 rounded-lg bg-slate-800/50 animate-pulse"
            />
          ) : user ? (
            <>
              <Link
                href="/problems/new"
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{locale === "en" ? "Submit a Challenge" : t("nav.submitProblem")}</span>
              </Link>
              <Link
                href="/notifications"
                aria-label={t("dash.notifications")}
                className="inline-flex items-center justify-center h-9 w-9 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 transition-colors shrink-0"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center h-9 px-3 rounded-lg text-sm font-medium text-slate-200 hover:text-white hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0"
              >
                {t("nav.dashboard")}
              </Link>
              {user.role === "admin" && (
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1 h-9 px-3 rounded-lg text-sm font-medium text-amber-200 bg-amber-950/60 border border-amber-500/30 hover:bg-amber-900/60 transition-colors whitespace-nowrap shrink-0"
                >
                  <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t("nav.admin")}</span>
                </Link>
              )}
              <Link
                href="/account-settings"
                aria-label={t("nav.accountSettings")}
                className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-sm text-slate-200 hover:text-white hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0"
              >
                <User className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="max-w-[90px] truncate">{user.fullName.split(" ")[0]}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                aria-label={t("nav.signOut")}
                className="inline-flex items-center justify-center h-9 w-9 rounded-lg text-slate-300 hover:text-rose-300 hover:bg-slate-800/60 transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <Link
                href="/auth/login"
                className="inline-flex items-center h-9 px-3.5 rounded-lg text-sm font-medium text-slate-200 hover:text-white hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0"
              >
                {t("nav.signin")}
              </Link>
              <Link
                href="/auth/signup"
                className="inline-flex items-center h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                {t("nav.getStarted")}
              </Link>
            </>
          )}
        </div>

        {/* Tablet / Mobile Menu Trigger */}
        <div className="flex xl:hidden items-center gap-2.5 shrink-0">
          <LanguageSwitcher />
          <button
            type="button"
            className="p-2 rounded-lg text-slate-200 hover:text-white hover:bg-slate-800/60"
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </nav>

      {mobileOpen && (
        <div
          id="mobile-menu"
          className="xl:hidden border-t border-slate-800 bg-[#0b1120] px-4 py-4 space-y-2"
        >
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="block px-3 py-2 rounded-lg text-base font-medium text-slate-100 hover:bg-slate-800/70"
            >
              {link.label}
            </Link>
          ))}
          <hr className="border-slate-800 my-2" />
          {!loading && user ? (
            <>
              <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="block px-3 py-2 rounded-lg text-base font-medium text-slate-100 hover:bg-slate-800/70">
                {t("nav.dashboard")}
              </Link>
              <Link href="/problems/new" onClick={() => setMobileOpen(false)} className="block px-3 py-2 rounded-lg text-base font-medium text-indigo-300 hover:bg-slate-800/70">
                {locale === "en" ? "Submit a Challenge" : t("nav.submitProblem")}
              </Link>
              <Link href="/my-problems" onClick={() => setMobileOpen(false)} className="block px-3 py-2 rounded-lg text-base font-medium text-slate-100 hover:bg-slate-800/70">
                {t("nav.myProblems")}
              </Link>
              {(user.role === "researcher" || user.role === "expert") && (
                <Link href="/profile" onClick={() => setMobileOpen(false)} className="block px-3 py-2 rounded-lg text-base font-medium text-slate-100 hover:bg-slate-800/70">
                  {t("nav.myProfile")}
                </Link>
              )}
              {user.role === "admin" && (
                <Link href="/admin" onClick={() => setMobileOpen(false)} className="block px-3 py-2 rounded-lg text-base font-medium text-amber-300 hover:bg-slate-800/70">
                  {t("dash.adminConsole")}
                </Link>
              )}
              <Link href="/account-settings" onClick={() => setMobileOpen(false)} className="block px-3 py-2 rounded-lg text-base font-medium text-slate-100 hover:bg-slate-800/70">
                {t("nav.accountSettings")}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full text-left px-3 py-2 rounded-lg text-base font-medium text-rose-300 hover:bg-slate-800/70"
              >
                {t("nav.signOut")}
              </button>
            </>
          ) : !loading ? (
            <div className="flex flex-col gap-2 pt-1">
              <Link href="/auth/login" onClick={() => setMobileOpen(false)} className="px-3 py-2 rounded-lg text-center font-medium text-slate-100 border border-slate-700">
                {t("nav.signin")}
              </Link>
              <Link href="/auth/signup" onClick={() => setMobileOpen(false)} className="px-3 py-2 rounded-lg text-center font-medium bg-indigo-600 text-white">
                {t("nav.getStarted")}
              </Link>
            </div>
          ) : null}
        </div>
      )}
    </header>
  );
}
