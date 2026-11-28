export type FeatureFlags = {
  assistantEnabled: boolean;
  multiAgentTeamsEnabled: boolean;
  learnedRankerEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceBanner: string;
};

const defaultFlags: FeatureFlags = {
  assistantEnabled: process.env.FLAG_ASSISTANT_ENABLED !== "false",
  multiAgentTeamsEnabled: process.env.FLAG_TEAMS_ENABLED !== "false",
  learnedRankerEnabled: process.env.FLAG_LEARNED_RANKER !== "false",
  maintenanceMode: process.env.MAINTENANCE_MODE === "true",
  maintenanceBanner: process.env.MAINTENANCE_BANNER || "",
};

const runtimeFlags: FeatureFlags = { ...defaultFlags };

export function getFeatureFlags(): FeatureFlags {
  return { ...runtimeFlags };
}

export function updateFeatureFlags(patch: Partial<FeatureFlags>): FeatureFlags {
  Object.assign(runtimeFlags, patch);
  return { ...runtimeFlags };
}
