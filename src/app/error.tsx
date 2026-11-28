"use client";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="max-w-xl mx-auto px-4 py-24 text-center">
      <div className="glass-panel rounded-2xl p-10" role="alert">
        <p className="text-sm font-semibold uppercase tracking-widest text-rose-300 mb-2">
          500 Server Error
        </p>
        <h1 className="text-3xl font-bold text-white mb-3">Something went wrong</h1>
        <p className="text-slate-300 text-sm mb-4">
          An unexpected error occurred while rendering this page.
        </p>
        {error.digest && (
          <p className="text-xs font-mono text-slate-400 mb-6">Reference: {error.digest}</p>
        )}
        <button
          type="button"
          onClick={reset}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors"
        >
          Try Again
        </button>
      </div>
    </div>
  );
}
