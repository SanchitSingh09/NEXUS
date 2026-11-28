import React from "react";
import Link from "next/link";
import { ShieldCheck, Scale, Eye, FileWarning } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassPrimitives";

export default function AiTransparencyPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6 text-slate-100">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-white flex items-center gap-2">
          <ShieldCheck className="w-7 h-7 text-emerald-400" />
          NEXUS Match AI Transparency & Responsible AI
        </h1>
        <p className="text-sm text-slate-300">
          How NEXUS Match ranks collaborators, verifies explanations, protects privacy, and lets you contest decisions.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <GlassCard className="p-5 space-y-2">
          <h2 className="text-base font-semibold flex items-center gap-2 text-indigo-300">
            <Eye className="w-4 h-4" />
            Evidence-First Explanations & Abstention
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Every match includes a 3-level &ldquo;Why was I matched?&rdquo; breakdown: plain summary, score
            contributions, grounded source citations, and counterfactual hints. When evidence is missing or weak,
            NEXUS explicitly abstains rather than fabricating a rationale.
          </p>
        </GlassCard>

        <GlassCard className="p-5 space-y-2">
          <h2 className="text-base font-semibold flex items-center gap-2 text-emerald-300">
            <Scale className="w-4 h-4" />
            Fairness & Anti-Bias Safeguards
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Protected attributes and institutional prestige markers are excluded from ranking features. Counterfactual
            fairness audits test score invariance across institution tiers, regions, and genders.
          </p>
        </GlassCard>

        <GlassCard className="p-5 space-y-2">
          <h2 className="text-base font-semibold flex items-center gap-2 text-amber-300">
            <ShieldCheck className="w-4 h-4" />
            4-Layer Guardrails & Fail-Safe Design
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Inputs, retrieved context, tool calls, and generated outputs pass through independent safety checks
            (injection filtering, PII masking, tool confirmation gating, and canary checks). Errors fail closed by
            withholding AI output.
          </p>
        </GlassCard>

        <GlassCard className="p-5 space-y-2">
          <h2 className="text-base font-semibold flex items-center gap-2 text-rose-300">
            <FileWarning className="w-4 h-4" />
            Contestability & Human Review
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Users can contest any match or report safety/bias concerns directly from a match card. Contests enter
            the admin moderation queue for human review and resolution.
          </p>
        </GlassCard>
      </div>

      <div className="pt-2">
        <Link href="/problems" className="text-sm text-indigo-300 hover:text-indigo-200 underline">
          Return to Problems & Matches
        </Link>
      </div>
    </div>
  );
}
