const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

export async function callAssistantAi(
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {}
): Promise<Response> {
  return fetch(`${AI_URL}/ai/v1${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      "X-Service-Secret": AI_SECRET,
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
  });
}
