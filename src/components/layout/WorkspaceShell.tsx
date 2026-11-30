"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Compass,
  FileText,
  GraduationCap,
  Briefcase,
  Users,
  Bell,
  UserCheck,
  Settings,
  HelpCircle,
  Shield,
  Search,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  LogOut,
  ChevronDown,
  Bot,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useApiQuery } from "@/hooks/useApi";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";

type SearchHit = {
  id: string;
  label: string;
  sub: string;
  href: string;
  kind: "Challenge" | "Researcher" | "Expert";
};

type NotificationItem = { id: string; readAt?: string | null };

function getPageTitle(pathname: string): string {
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) return "Dashboard";
  if (pathname === "/problems/new") return "Submit a Challenge";
  if (pathname.startsWith("/problems/")) return "Challenge Details";
  if (pathname === "/problems" || pathname.startsWith("/domains")) return "Explore Challenges";
  if (pathname.startsWith("/my-problems")) return "My Challenges";
  if (pathname.startsWith("/drafts")) return "My Drafts";
  if (pathname.startsWith("/privacy")) return "Privacy & Sharing";
  if (pathname.startsWith("/researchers")) return "Researchers";
  if (pathname.startsWith("/experts")) return "Industry & Experts";
  if (pathname.startsWith("/assistant")) return "Match Assistant";
  if (pathname.startsWith("/notifications")) return "Notifications";
  if (pathname.startsWith("/profile")) return "My Profile";
  if (pathname.startsWith("/account-settings")) return "Settings";
  if (pathname.startsWith("/ai-transparency")) return "Help & Transparency";
  if (pathname.startsWith("/admin")) return "Admin Console";
  if (pathname.startsWith("/status")) return "System Status";
  return "NEXUS Match";
}

function isNavItemActive(pathname: string, href: string): boolean {
  if (pathname === href) return true;
  if (href === "/problems" && pathname === "/problems/new") return false;
  if (href === "/problems" && pathname.startsWith("/domains")) return true;
  if (href !== "/dashboard" && pathname.startsWith(`${href}/`)) return true;
  return false;
}

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const notifications = useApiQuery<NotificationItem[]>(user ? "/notifications?limit=20" : null);
  const unreadCount = (notifications.data ?? []).filter((n) => !n.readAt).length;

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSearchOpen(false);
        setProfileMenuOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const [pRes, rRes, eRes] = await Promise.all([
          fetch(`/api/v1/problems?text=${encodeURIComponent(q)}&limit=3`),
          fetch(`/api/v1/researchers?search=${encodeURIComponent(q)}&limit=3`),
          fetch(`/api/v1/experts?search=${encodeURIComponent(q)}&limit=3`),
        ]);
        const hits: SearchHit[] = [];
        if (pRes.ok) {
          const pj = await pRes.json();
          for (const item of pj.data ?? []) {
            hits.push({
              id: item.id,
              label: item.title,
              sub: item.domain?.name ?? item.urgency,
              href: `/problems/${item.id}`,
              kind: "Challenge",
            });
          }
        }
        if (rRes.ok) {
          const rj = await rRes.json();
          for (const item of rj.data ?? []) {
            hits.push({
              id: item.id,
              label: item.user?.fullName ?? "Researcher",
              sub: item.institution?.name ?? item.department ?? "Academic Researcher",
              href: `/researchers/${item.id}`,
              kind: "Researcher",
            });
          }
        }
        if (eRes.ok) {
          const ej = await eRes.json();
          for (const item of ej.data ?? []) {
            hits.push({
              id: item.id,
              label: item.user?.fullName ?? "Expert",
              sub: item.jobTitle ?? item.industrySector ?? "Industry Expert",
              href: `/experts/${item.id}`,
              kind: "Expert",
            });
          }
        }
        setSearchResults(hits);
        setSearchOpen(true);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleLogout = async () => {
    setProfileMenuOpen(false);
    await logout(false);
    router.push("/");
  };

  const primaryNav = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/problems", label: "Explore Challenges", icon: Compass },
    { href: "/my-problems", label: "My Challenges", icon: FileText },
    { href: "/drafts", label: "My Drafts", icon: FileText },
    { href: "/researchers", label: "Researchers", icon: GraduationCap },
    { href: "/experts", label: "Industry & Experts", icon: Briefcase },
    { href: "/assistant", label: "Match Assistant", icon: Bot },
    { href: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount > 0 ? unreadCount : undefined },
  ];

  const secondaryNav = [
    ...(user && (user.role === "researcher" || user.role === "expert")
      ? [{ href: "/profile", label: "My Profile", icon: UserCheck }]
      : []),
    ...(user?.role === "admin" ? [{ href: "/admin", label: "Admin Console", icon: Shield }] : []),
    { href: "/privacy", label: "Privacy & Sharing", icon: Shield },
    { href: "/account-settings", label: "Settings", icon: Settings },
    { href: "/ai-transparency", label: "Help & Transparency", icon: HelpCircle },
  ];

  const initials = (user?.fullName || "N")
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  return (
    <div className="min-h-screen flex bg-[#060a14] text-slate-100">
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        aria-label="Workspace navigation"
        className={`hidden lg:flex flex-col border-r border-slate-800/90 bg-[#070b15] transition-all duration-200 shrink-0 ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 border-b border-slate-800/80 flex items-center justify-between gap-2">
          <Link
            href="/"
            title="NEXUS Match Public Home"
            className="flex items-center gap-2.5 text-sm font-bold text-white whitespace-nowrap overflow-hidden"
          >
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white text-xs font-extrabold">
              N
            </span>
            {!collapsed && <span className="truncate">NEXUS Match</span>}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <nav className="space-y-1">
            {!collapsed && (
              <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Workspace
              </p>
            )}
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const active = isNavItemActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={`flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? "bg-indigo-600/20 text-indigo-200 border border-indigo-500/30"
                      : "text-slate-300 hover:text-white hover:bg-slate-800/60 border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && item.badge !== undefined && (
                    <span className="px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-600 text-white">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <nav className="space-y-1 pt-4 border-t border-slate-800/80">
            {!collapsed && (
              <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Account
              </p>
            )}
            {secondaryNav.map((item) => {
              const Icon = item.icon;
              const active = isNavItemActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={`flex items-center gap-3 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? "bg-indigo-600/20 text-indigo-200 border border-indigo-500/30"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/60 border border-transparent"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom CTA */}
        {!collapsed && (
          <div className="p-3 border-t border-slate-800/80">
            <Link
              href="/problems/new"
              className="flex items-center justify-center gap-2 w-full h-9 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Submit a Challenge
            </Link>
          </div>
        )}
      </aside>

      {/* Main Column: Compact Top Header + Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 border-b border-slate-800/80 bg-[#070b15]/95 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? "Close workspace menu" : "Open workspace menu"}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <span className="text-sm font-semibold text-white truncate">{getPageTitle(pathname)}</span>
          </div>

          {/* Global Search */}
          <div ref={searchRef} className="relative flex-1 max-w-md hidden sm:block">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
              onChange={(e) => {
                const v = e.target.value;
                setSearchQuery(v);
                if (v.trim().length < 2) {
                  setSearchResults([]);
                  setSearching(false);
                  setSearchOpen(false);
                }
              }}
              placeholder="Search challenges, researchers, experts..."
              aria-label="Global workspace search"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-900/90 border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            />
            {searchOpen && (searchResults.length > 0 || searching) && (
              <div className="absolute left-0 right-0 mt-1.5 rounded-xl border border-slate-700 bg-[#0b1120] shadow-xl p-2 z-50 space-y-1 max-h-80 overflow-y-auto">
                {searching && <p className="px-3 py-2 text-xs text-slate-400">Searching…</p>}
                {searchResults.map((hit) => (
                  <Link
                    key={`${hit.kind}-${hit.id}`}
                    href={hit.href}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-slate-800/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">{hit.label}</p>
                      <p className="text-[11px] text-slate-400 truncate">{hit.sub}</p>
                    </div>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-800 text-indigo-300 shrink-0">
                      {hit.kind}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2.5 shrink-0">
            <LanguageSwitcher />

            <Link
              href="/notifications"
              aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
              className="relative inline-flex items-center justify-center h-9 w-9 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 transition-colors"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-indigo-500" />
              )}
            </Link>

            {/* Profile Dropdown */}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-expanded={profileMenuOpen}
                className="inline-flex items-center gap-2 h-9 pl-1.5 pr-2.5 rounded-lg border border-slate-800 bg-slate-900/80 hover:border-slate-700 text-xs font-medium text-slate-200 transition-colors"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-indigo-600/30 border border-indigo-500/40 text-[11px] font-bold text-indigo-200">
                  {initials}
                </span>
                <span className="hidden md:inline max-w-[110px] truncate">{user?.fullName || "Account"}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-slate-700 bg-[#0b1120] shadow-xl py-1.5 z-50 text-xs">
                  <div className="px-3 py-2 border-b border-slate-800">
                    <p className="font-semibold text-white truncate">{user?.fullName}</p>
                    <p className="text-[11px] text-slate-400 truncate">{user?.email}</p>
                  </div>
                  {(user?.role === "researcher" || user?.role === "expert") && (
                    <Link
                      href="/profile"
                      onClick={() => setProfileMenuOpen(false)}
                      className="block px-3 py-2 text-slate-200 hover:bg-slate-800/70"
                    >
                      My Profile
                    </Link>
                  )}
                  <Link
                    href="/account-settings"
                    onClick={() => setProfileMenuOpen(false)}
                    className="block px-3 py-2 text-slate-200 hover:bg-slate-800/70"
                  >
                    Account Settings
                  </Link>
                  <Link
                    href="/ai-transparency"
                    onClick={() => setProfileMenuOpen(false)}
                    className="block px-3 py-2 text-slate-200 hover:bg-slate-800/70"
                  >
                    Help &amp; Support
                  </Link>
                  <hr className="border-slate-800 my-1" />
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full text-left px-3 py-2 text-rose-300 hover:bg-slate-800/70 flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-b border-slate-800 bg-[#0b1120] px-4 py-3 space-y-1">
            {[...primaryNav, ...secondaryNav].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-slate-200 hover:bg-slate-800/70"
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        )}

        <main
          id="main-content"
          className={`flex-1 px-4 sm:px-6 lg:px-8 pb-10 w-full mx-auto ${
            pathname.startsWith("/problems/") && pathname !== "/problems/new"
              ? "pt-4 sm:pt-5 lg:pt-6 max-w-[1720px]"
              : "pt-6 sm:pt-8 lg:pt-10 max-w-7xl"
          }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
