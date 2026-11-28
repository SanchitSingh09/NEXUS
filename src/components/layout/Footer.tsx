"use client";

import Link from "next/link";
import { useI18n } from "@/components/i18n/I18nProvider";

export function Footer() {
  const { t } = useI18n();
  const isDev = process.env.NODE_ENV === "development";
  return (
    <footer className="mt-auto border-t border-slate-800 bg-slate-950/90">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-sm">
          {/* Platform Identity */}
          <div className="space-y-3">
            <Link href="/" className="inline-flex items-center gap-2.5 text-base font-bold text-white">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white text-xs font-extrabold">
                N
              </span>
              <span>NEXUS Match</span>
            </Link>
            <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
              {t("footer.tagline")}
            </p>
          </div>

          {/* Explore */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">Explore</h3>
            <ul className="space-y-2 text-slate-400">
              <li>
                <Link href="/problems" className="hover:text-white transition-colors">
                  Browse Challenges
                </Link>
              </li>
              <li>
                <Link href="/#how-it-works" className="hover:text-white transition-colors">
                  How It Works
                </Link>
              </li>
              <li>
                <Link href="/researchers" className="hover:text-white transition-colors">
                  Research Opportunities
                </Link>
              </li>
              <li>
                <Link href="/#collaboration" className="hover:text-white transition-colors">
                  Collaboration
                </Link>
              </li>
            </ul>
          </div>

          {/* Participate */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">Participate</h3>
            <ul className="space-y-2 text-slate-400">
              <li>
                <Link href="/problems/new" className="hover:text-white transition-colors">
                  Submit a Challenge
                </Link>
              </li>
              <li>
                <Link href="/auth/signup" className="hover:text-white transition-colors">
                  Join as a Researcher
                </Link>
              </li>
              <li>
                <Link href="/experts" className="hover:text-white transition-colors">
                  Industry &amp; Field Experts
                </Link>
              </li>
              <li>
                <Link href="/auth/login" className="hover:text-white transition-colors">
                  {t("nav.signin")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Information */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">Information</h3>
            <ul className="space-y-2 text-slate-400">
              <li>
                <Link href="/ai-transparency" className="hover:text-white transition-colors">
                  AI Transparency &amp; Ethics
                </Link>
              </li>
              <li>
                <Link href="/status" className="hover:text-white transition-colors">
                  System Status
                </Link>
              </li>
              <li>
                <Link href="/api/docs" className="hover:text-white transition-colors">
                  API Documentation
                </Link>
              </li>
              {isDev && (
                <li>
                  <Link href="/auth/dev-mailbox" className="text-indigo-300 hover:text-indigo-200 transition-colors">
                    Dev Mailbox
                  </Link>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>NEXUS Match — Societal Challenge &amp; Research Collaboration Platform</span>
          <span>Open Knowledge Discovery &amp; Responsible AI</span>
        </div>
      </div>
    </footer>
  );
}
