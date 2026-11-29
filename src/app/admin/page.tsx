"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import { Shield } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useApiQuery } from "@/hooks/useApi";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { GlassCard, StateView, StatusBadge } from "@/components/ui/GlassPrimitives";

const FindCollaboratorsPanel = dynamic(
  () => import("@/components/search/FindCollaboratorsPanel").then((m) => m.FindCollaboratorsPanel),
  { ssr: false }
);
const MatchLabPanel = dynamic(
  () => import("@/components/matches/MatchLabPanel").then((m) => m.MatchLabPanel),
  { ssr: false }
);
const AdminAgentTracesPanel = dynamic(
  () => import("@/components/assistant/AdminAgentTracesPanel").then((m) => m.AdminAgentTracesPanel),
  { ssr: false }
);
const AdminTeamLabPanel = dynamic(
  () => import("@/components/teams/AdminTeamLabPanel").then((m) => m.AdminTeamLabPanel),
  { ssr: false }
);
const AdminLearningLabPanel = dynamic(
  () => import("@/components/learning/AdminLearningLabPanel").then((m) => m.AdminLearningLabPanel),
  { ssr: false }
);
const AdminQualitySafetyPanel = dynamic(
  () => import("@/components/safety/AdminQualitySafetyPanel").then((m) => m.AdminQualitySafetyPanel),
  { ssr: false }
);
const AdminOperationsPanel = dynamic(
  () => import("@/components/ops/AdminOperationsPanel").then((m) => m.AdminOperationsPanel),
  { ssr: false }
);
const AdminMultilingualPanel = dynamic(
  () => import("@/components/i18n/AdminMultilingualPanel").then((m) => m.AdminMultilingualPanel),
  { ssr: false }
);
const AdminResearchDataPanel = dynamic(
  () => import("@/components/admin/AdminResearchDataPanel").then((m) => m.AdminResearchDataPanel),
  { ssr: false }
);

type AdminUser = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  status: string;
  createdAt: string;
};

type AdminProblem = {
  id: string;
  title: string;
  status: string;
  urgency: string;
};

type AuditEntry = {
  id: string;
  actorId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  createdAt: string;
};

type AiStatusResponse = {
  ready: {
    status: string;
    models_loaded: boolean;
    load_time_seconds?: number;
    attention_model?: string;
    embedding_model?: string;
    tokenizers?: Record<string, string>;
  };
  recentRequests: Array<{
    id: string;
    endpoint: string;
    model: string;
    latencyMs: number | null;
    tokensIn: number | null;
    status: string;
    error: string | null;
    createdAt: string;
  }>;
  lastHourMetrics: {
    count: number;
    p50Ms: number | null;
    p95Ms: number | null;
  };
};

type EvalReport = {
  provider: string;
  dataset_size: number;
  kappa: { domain: number; urgency: number };
  variants: Array<{
    variant: string;
    json_valid_after_repair_rate: number;
    domain_accuracy: number;
    skill_f1: number;
    urgency_accuracy: number;
    latency_p95_ms: number;
  }>;
};

export default function AdminConsolePage() {
  const { user, showToast } = useAuth();
  const [tab, setTab] = useState<"users" | "problems" | "audit" | "ai" | "promptlab" | "searchlab" | "matchlab" | "traces" | "teamlab" | "learninglab" | "safety" | "ops" | "multilingual">("users");
  const [labText, setLabText] = useState("Across 14 villages in Nalgonda, handpumps show fluoride above 3.2 mg/L in summer affecting 18,500 residents.");
  const [labVariant, setLabVariant] = useState("fewshot");
  const [labOutput, setLabOutput] = useState<unknown>(null);
  const [labLoading, setLabLoading] = useState(false);

  const isAdmin = user?.role === "admin";
  const users = useApiQuery<AdminUser[]>(isAdmin && tab === "users" ? "/users?limit=30" : null);
  const problems = useApiQuery<AdminProblem[]>(isAdmin && (tab === "problems" || tab === "matchlab") ? "/problems?limit=30" : null);
  const auditLogs = useApiQuery<AuditEntry[]>(isAdmin && tab === "audit" ? "/audit-log?limit=30" : null);
  const aiStatus = useApiQuery<AiStatusResponse>(isAdmin && tab === "ai" ? "/ai/status" : null);
  const evalReport = useApiQuery<EvalReport>(isAdmin && tab === "promptlab" ? "/ai/eval" : null);
  const searchAdmin = useApiQuery<{ info: Record<string, unknown> | null; failedJobs: Array<{ id: string; entityType: string; entityId: string; lastError?: string | null }> }>(
    isAdmin && tab === "searchlab" ? "/search/admin" : null
  );

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <GlassCard>
          <h1 className="text-2xl font-bold text-white mb-2">403 — Admin Access Required</h1>
          <p className="text-sm text-slate-300">Only platform administrators can access this console.</p>
        </GlassCard>
      </div>
    );
  }

  const updateUserStatus = async (id: string, status: string) => {
    try {
      await apiClient.patch(`/users/${id}`, { status });
      showToast("User status updated.", "success");
      users.refetch();
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Update failed.", "error");
    }
  };

  const moderateProblem = async (id: string, status: string) => {
    try {
      await apiClient.patch(`/problems/${id}`, { status });
      showToast("Problem status updated.", "success");
      problems.refetch();
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Update failed.", "error");
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-white flex items-center gap-2">
          <Shield className="w-7 h-7 text-amber-300" aria-hidden="true" />
          Admin Console
        </h1>
        <div role="tablist" aria-label="Admin sections" className="flex flex-wrap gap-2">
          {(["users", "problems", "audit", "ai", "promptlab", "searchlab", "matchlab", "traces", "teamlab", "learninglab", "safety", "ops", "multilingual"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 rounded-xl text-sm font-medium capitalize transition-colors ${
                tab === t
                  ? "bg-indigo-600 text-white"
                  : "border border-slate-600 text-slate-300 hover:bg-slate-800/60"
              }`}
            >
              {t === "audit" ? "Audit Log" : t === "ai" ? "AI Status" : t === "promptlab" ? "Prompt Lab" : t === "searchlab" ? "Search Lab" : t === "matchlab" ? "Match Lab" : t === "traces" ? "Agent Traces" : t === "teamlab" ? "Team Lab" : t === "learninglab" ? "Learning Lab" : t === "safety" ? "Quality & Safety" : t === "ops" ? "Operations" : t === "multilingual" ? "Multilingual" : t}
            </button>
          ))}
        </div>
      </div>

      {tab === "users" && (
        <StateView loading={users.loading} error={users.error} data={users.data} onRetry={users.refetch}>
          {(list) => (
            <GlassCard className="overflow-x-auto p-0">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-700/60 text-slate-300">
                  <tr>
                    <th className="p-4">Name</th>
                    <th className="p-4">Email</th>
                    <th className="p-4">Role</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {list.map((u) => (
                    <tr key={u.id}>
                      <td className="p-4 font-medium text-white">{u.fullName}</td>
                      <td className="p-4 text-slate-300">{u.email}</td>
                      <td className="p-4"><StatusBadge label={u.role} variant="info" /></td>
                      <td className="p-4">
                        <StatusBadge
                          label={u.status}
                          variant={u.status === "active" ? "success" : u.status === "suspended" ? "danger" : "warning"}
                        />
                      </td>
                      <td className="p-4">
                        {u.status !== "suspended" ? (
                          <button
                            type="button"
                            onClick={() => updateUserStatus(u.id, "suspended")}
                            className="text-xs px-3 py-1 rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-950/60"
                          >
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => updateUserStatus(u.id, "active")}
                            className="text-xs px-3 py-1 rounded-lg border border-emerald-500/40 text-emerald-300 hover:bg-emerald-950/60"
                          >
                            Activate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </GlassCard>
          )}
        </StateView>
      )}

      {tab === "problems" && (
        <StateView loading={problems.loading} error={problems.error} data={problems.data} onRetry={problems.refetch}>
          {(list) => (
            <div className="space-y-3">
              {list.map((p) => (
                <GlassCard key={p.id} className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-semibold text-white">{p.title}</h2>
                    <div className="flex gap-2 mt-1">
                      <StatusBadge label={p.urgency} variant="neutral" />
                      <StatusBadge label={p.status} variant="info" />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => moderateProblem(p.id, "under_review")}
                      className="text-xs px-3 py-1.5 rounded-lg border border-slate-600 text-slate-200 hover:bg-slate-800"
                    >
                      Under Review
                    </button>
                    <button
                      type="button"
                      onClick={() => moderateProblem(p.id, "matched")}
                      className="text-xs px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500"
                    >
                      Mark Matched
                    </button>
                  </div>
                </GlassCard>
              ))}
            </div>
          )}
        </StateView>
      )}

      {tab === "audit" && (
        <StateView loading={auditLogs.loading} error={auditLogs.error} data={auditLogs.data} onRetry={auditLogs.refetch}>
          {(list) => (
            <GlassCard className="overflow-x-auto p-0">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-700/60 text-slate-300">
                  <tr>
                    <th className="p-4">Timestamp</th>
                    <th className="p-4">Action</th>
                    <th className="p-4">Entity</th>
                    <th className="p-4">Actor ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {list.map((a) => (
                    <tr key={a.id}>
                      <td className="p-4 text-slate-400 font-mono text-xs">
                        {new Date(a.createdAt).toLocaleString()}
                      </td>
                      <td className="p-4 text-indigo-300 font-mono text-xs">{a.action}</td>
                      <td className="p-4 text-slate-300 text-xs">{a.entityType || "—"}</td>
                      <td className="p-4 text-slate-400 font-mono text-xs">{a.actorId || "system"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </GlassCard>
          )}
        </StateView>
      )}
      {tab === "ai" && (
        <StateView loading={aiStatus.loading} error={aiStatus.error} data={aiStatus.data} onRetry={aiStatus.refetch}>
          {(ai) => (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <GlassCard>
                  <div className="text-xs text-slate-400">AI Service Status</div>
                  <div className="mt-1 flex items-center gap-2">
                    <StatusBadge
                      label={ai.ready.models_loaded ? "Models Loaded" : ai.ready.status}
                      variant={ai.ready.models_loaded ? "success" : "warning"}
                    />
                    {ai.ready.load_time_seconds !== undefined && (
                      <span className="text-xs font-mono text-slate-300">
                        ({ai.ready.load_time_seconds}s startup)
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-300 mt-2">
                    Attention: <code>{ai.ready.attention_model || "—"}</code>
                    <br />
                    Embedding: <code>{ai.ready.embedding_model || "—"}</code>
                  </div>
                </GlassCard>

                <GlassCard>
                  <div className="text-xs text-slate-400">Last Hour Requests</div>
                  <div className="text-2xl font-bold text-white mt-1">{ai.lastHourMetrics.count}</div>
                </GlassCard>

                <GlassCard>
                  <div className="text-xs text-slate-400">Last Hour Latency (p50 / p95)</div>
                  <div className="text-2xl font-bold text-white mt-1 font-mono">
                    {ai.lastHourMetrics.p50Ms ?? "—"} ms / {ai.lastHourMetrics.p95Ms ?? "—"} ms
                  </div>
                </GlassCard>
              </div>

              <GlassCard className="overflow-x-auto p-0">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-700/60 text-slate-300">
                    <tr>
                      <th className="p-4">Time</th>
                      <th className="p-4">Endpoint</th>
                      <th className="p-4">Model</th>
                      <th className="p-4">Latency</th>
                      <th className="p-4">Tokens In</th>
                      <th className="p-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {ai.recentRequests.map((r) => (
                      <tr key={r.id}>
                        <td className="p-4 text-xs text-slate-400 font-mono">
                          {new Date(r.createdAt).toLocaleString()}
                        </td>
                        <td className="p-4 text-xs font-mono text-indigo-300">{r.endpoint}</td>
                        <td className="p-4 text-xs text-slate-300">{r.model}</td>
                        <td className="p-4 text-xs font-mono text-slate-200">{r.latencyMs ?? "—"} ms</td>
                        <td className="p-4 text-xs font-mono text-slate-300">{r.tokensIn ?? "—"}</td>
                        <td className="p-4">
                          <StatusBadge
                            label={r.error ? `${r.status} (${r.error})` : r.status}
                            variant={r.status === "ok" ? "success" : "warning"}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </GlassCard>
            </div>
          )}
        </StateView>
      )}
      {tab === "promptlab" && (
        <div className="space-y-6">
          <GlassCard className="space-y-4">
            <h2 className="text-lg font-semibold text-white">Prompt Lab — Variant Runner</h2>
            <textarea
              rows={4}
              value={labText}
              onChange={(e) => setLabText(e.target.value)}
              className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
            />
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={labVariant}
                onChange={(e) => setLabVariant(e.target.value)}
                className="glass-input px-3 py-2 rounded-xl text-sm"
              >
                <option value="zeroshot">extract_v1_zeroshot</option>
                <option value="fewshot">extract_v1_fewshot</option>
                <option value="cot">extract_v1_cot</option>
                <option value="cot_twostep">extract_v1_cot_twostep</option>
                <option value="selfconsistency">extract_v1_selfconsistency</option>
              </select>
              <button
                type="button"
                disabled={labLoading}
                onClick={async () => {
                  setLabLoading(true);
                  try {
                    const res = await apiClient.post("/ai/problems/structure", {
                      text: labText,
                      variant: labVariant,
                    });
                    setLabOutput(res.data);
                  } catch (err) {
                    showToast(err instanceof ApiClientError ? err.message : "Prompt Lab run failed.", "error");
                  } finally {
                    setLabLoading(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium"
              >
                {labLoading ? "Running..." : "Run Variant"}
              </button>
            </div>
            {Boolean(labOutput) && (
              <pre className="p-4 rounded-xl bg-slate-950/80 border border-slate-700/50 text-xs text-cyan-200 overflow-x-auto">
                {JSON.stringify(labOutput, null, 2)}
              </pre>
            )}
          </GlassCard>

          <StateView loading={evalReport.loading} error={evalReport.error} data={evalReport.data} onRetry={evalReport.refetch}>
            {(rep) => (
              <GlassCard className="overflow-x-auto p-0">
                <div className="p-4 border-b border-slate-700/60 flex justify-between items-center">
                  <h2 className="font-semibold text-white">Latest Evaluation Summary ({rep.provider})</h2>
                  <span className="text-xs text-slate-300">n={rep.dataset_size} • κ(domain)={rep.kappa.domain}</span>
                </div>
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-700/60 text-slate-300">
                    <tr>
                      <th className="p-4">Variant</th>
                      <th className="p-4">Valid JSON</th>
                      <th className="p-4">Domain Acc</th>
                      <th className="p-4">Skill F1</th>
                      <th className="p-4">Urgency Acc</th>
                      <th className="p-4">p95 (ms)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {rep.variants.map((v) => (
                      <tr key={v.variant}>
                        <td className="p-4 font-mono text-indigo-300">{v.variant}</td>
                        <td className="p-4">{(v.json_valid_after_repair_rate * 100).toFixed(1)}%</td>
                        <td className="p-4">{(v.domain_accuracy * 100).toFixed(1)}%</td>
                        <td className="p-4">{(v.skill_f1 * 100).toFixed(1)}%</td>
                        <td className="p-4">{(v.urgency_accuracy * 100).toFixed(1)}%</td>
                        <td className="p-4 font-mono">{v.latency_p95_ms}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </GlassCard>
            )}
          </StateView>
        </div>
      )}
      {tab === "searchlab" && (
        <div className="space-y-6">
          <AdminResearchDataPanel />
          <GlassCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-white">Index Health &amp; Operations</h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await apiClient.post("/search/admin", { action: "verify" });
                    showToast("Consistency check complete.", "success");
                    searchAdmin.refetch();
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-600 text-xs text-slate-200 hover:bg-slate-800"
                >
                  Verify &amp; Repair
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiClient.post("/search/admin", { action: "rebuild" });
                    showToast("Full index rebuild triggered.", "success");
                    searchAdmin.refetch();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium"
                >
                  Rebuild All Indexes
                </button>
              </div>
            </div>
            {searchAdmin.data?.info && (
              <pre className="p-3 rounded-xl bg-slate-950/70 border border-slate-700/50 text-xs text-cyan-200 overflow-x-auto">
                {JSON.stringify(searchAdmin.data.info, null, 2)}
              </pre>
            )}
            {searchAdmin.data?.failedJobs && searchAdmin.data.failedJobs.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-rose-300">Failed Index Jobs</h3>
                {searchAdmin.data.failedJobs.map((j) => (
                  <div key={j.id} className="flex items-center justify-between p-2 rounded-lg bg-rose-950/40 text-xs">
                    <span>{j.entityType}:{j.entityId} — {j.lastError}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.post("/search/admin", { retryJobId: j.id });
                        showToast("Job re-queued.", "info");
                        searchAdmin.refetch();
                      }}
                      className="px-2 py-1 rounded bg-rose-700 text-white"
                    >
                      Retry
                    </button>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <FindCollaboratorsPanel defaultQuery="rural fluoride water filtration" />
        </div>
      )}

      {tab === "matchlab" && (
        <MatchLabPanel problems={(problems.data ?? []).map((p) => ({ id: p.id, title: p.title }))} />
      )}

      {tab === "traces" && <AdminAgentTracesPanel />}

      {tab === "teamlab" && <AdminTeamLabPanel />}

      {tab === "learninglab" && <AdminLearningLabPanel />}

      {tab === "safety" && <AdminQualitySafetyPanel />}

      {tab === "ops" && <AdminOperationsPanel />}

      {tab === "multilingual" && <AdminMultilingualPanel />}
    </div>
  );
}
