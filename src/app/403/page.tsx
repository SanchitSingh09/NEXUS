import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export default function ForbiddenPage() {
  return (
    <div className="max-w-xl mx-auto px-4 py-24 text-center">
      <div className="glass-panel rounded-2xl p-10">
        <ShieldAlert className="w-12 h-12 text-amber-400 mx-auto mb-3" aria-hidden="true" />
        <p className="text-sm font-semibold uppercase tracking-widest text-amber-300 mb-2">
          403 Forbidden
        </p>
        <h1 className="text-3xl font-bold text-white mb-3">Access Denied</h1>
        <p className="text-slate-300 text-sm mb-6">
          You do not have permission to view this page with your current account role.
        </p>
        <div className="flex justify-center gap-3">
          <Link
            href="/dashboard"
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors"
          >
            Go to Dashboard
          </Link>
          <Link
            href="/"
            className="px-5 py-2.5 rounded-xl border border-slate-600 text-slate-200 hover:bg-slate-800/60 text-sm font-medium transition-colors"
          >
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}
