"use client";

import React from "react";
import { AlertTriangle } from "lucide-react";

export function DegradationBanner({
  level = 0,
  message,
}: {
  level?: number;
  message?: string;
}) {
  if (level <= 0 && !message) return null;

  const defaultMsg =
    level >= 5
      ? "Safe Mode is active: generative AI explanations are temporarily paused."
      : level >= 2
        ? "Explanations are temporarily unavailable; matches show verified scores only."
        : "Some AI ranking stages are degraded; results may have reduced precision.";

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full px-4 py-2 bg-amber-950/80 border-b border-amber-700/50 text-amber-200 text-xs flex items-center justify-center gap-2"
    >
      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" aria-hidden="true" />
      <span>{message || defaultMsg}</span>
    </div>
  );
}
