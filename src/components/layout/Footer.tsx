import Link from "next/link";

export function Footer() {
  const isDev = process.env.NODE_ENV === "development";
  return (
    <footer className="mt-auto border-t border-slate-800/80 glass-panel">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-300">
        <div>
          <span className="font-semibold text-white">NEXUS Match</span> — Connecting societal challenges with academic researchers and industry experts.
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-5">
          <Link href="/domains" className="hover:text-white transition-colors">
            Domains
          </Link>
          <Link href="/problems" className="hover:text-white transition-colors">
            Problems
          </Link>
          <Link href="/researchers" className="hover:text-white transition-colors">
            Researchers
          </Link>
          <Link href="/experts" className="hover:text-white transition-colors">
            Experts
          </Link>
          <Link href="/api/docs" className="hover:text-white transition-colors">
            API Docs
          </Link>
          {isDev && (
            <Link href="/auth/dev-mailbox" className="text-indigo-300 hover:text-indigo-200 transition-colors">
              Dev Mailbox
            </Link>
          )}
        </nav>
      </div>
    </footer>
  );
}
