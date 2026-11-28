"use client";

import React, { useState, useEffect } from "react";
import { ShieldCheck } from "lucide-react";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { GlassCard } from "@/components/ui/GlassPrimitives";

export default function ProfileEditorPage() {
  const { user, showToast, refreshUser } = useAuth();
  const isResearcher = user?.role === "researcher";
  const isExpert = user?.role === "expert";
  const profileId = isResearcher ? user?.researcherProfile?.id : user?.expertProfile?.id;

  const [bio, setBio] = useState("");
  const [availability, setAvailability] = useState<"open" | "limited" | "closed">("open");
  const [weeklyHoursCapacity, setWeeklyHoursCapacity] = useState(10);
  const [discoverable, setDiscoverable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!profileId || (!isResearcher && !isExpert)) return;
    const endpoint = isResearcher ? `/researchers/${profileId}` : `/experts/${profileId}`;
    apiClient
      .get<{
        bio?: string;
        availability: "open" | "limited" | "closed";
        weeklyHoursCapacity: number;
        discoverable?: boolean;
      }>(endpoint)
      .then((res) => {
        setBio(res.data.bio || "");
        setAvailability(res.data.availability);
        setWeeklyHoursCapacity(res.data.weeklyHoursCapacity);
        setDiscoverable(Boolean(res.data.discoverable));
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, [profileId, isResearcher, isExpert]);

  if (!user || (!isResearcher && !isExpert)) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <GlassCard>
          <h1 className="text-xl font-bold text-white mb-2">Profile Editor</h1>
          <p className="text-sm text-slate-300">
            Profile editing is available for Researcher and Industry Expert accounts.
          </p>
        </GlassCard>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileId) return;
    setSaving(true);
    try {
      const endpoint = isResearcher ? `/researchers/${profileId}` : `/experts/${profileId}`;
      await apiClient.patch(endpoint, { bio, availability, weeklyHoursCapacity, discoverable });
      await refreshUser();
      showToast(
        discoverable
          ? "Profile saved and queued for collaborator search indexing."
          : "Profile saved. Your profile is excluded from collaborator search.",
        "success"
      );
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Failed to save profile.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-white">My Profile Editor</h1>
        <p className="text-sm text-slate-300 mt-1">
          Update your availability, expertise summary, and collaborator search privacy.
        </p>
      </div>

      <GlassCard>
        {!loaded ? (
          <p className="text-sm text-slate-300">Loading profile...</p>
        ) : (
          <form onSubmit={handleSave} className="space-y-5">
            <div className="p-4 rounded-xl bg-slate-900/70 border border-indigo-500/30 space-y-2">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={discoverable}
                  onChange={(e) => setDiscoverable(e.target.checked)}
                  className="mt-1 rounded border-slate-500 bg-slate-800 text-indigo-500"
                />
                <div>
                  <span className="font-semibold text-white text-sm flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                    Make my profile discoverable in collaborator search
                  </span>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    When enabled, your <strong>bio, skills, publications, and projects</strong> are indexed for semantic collaborator matching. Your <strong>email address, phone number, and private messages</strong> are never indexed. Turning this off removes your profile from search within 60 seconds.
                  </p>
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prof-avail" className="block text-sm font-medium text-slate-200 mb-1.5">
                  Availability
                </label>
                <select
                  id="prof-avail"
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value as "open" | "limited" | "closed")}
                  className="glass-input w-full px-3 py-2.5 rounded-xl text-sm"
                >
                  <option value="open">Open</option>
                  <option value="limited">Limited</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
              <div>
                <label htmlFor="prof-hours" className="block text-sm font-medium text-slate-200 mb-1.5">
                  Weekly Hours Capacity
                </label>
                <input
                  id="prof-hours"
                  type="number"
                  min={0}
                  max={60}
                  value={weeklyHoursCapacity}
                  onChange={(e) => setWeeklyHoursCapacity(parseInt(e.target.value) || 0)}
                  className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="prof-bio" className="block text-sm font-medium text-slate-200 mb-1.5">
                Biography &amp; Focus Areas
              </label>
              <textarea
                id="prof-bio"
                rows={5}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </form>
        )}
      </GlassCard>
    </div>
  );
}
