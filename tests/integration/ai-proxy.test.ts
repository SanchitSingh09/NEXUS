import { NextRequest } from "next/server";
import { POST as tokensProxyPOST } from "@/app/api/v1/ai/analyze/tokens/route";
import { signAccessToken, generateOpaqueToken } from "@/lib/auth/tokens";

describe("AI Proxy Routes Integration", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/ai/analyze/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Clean water in rural villages." }),
    });
    const res = await tokensProxyPOST(req);
    expect(res.status).toBe(401);
  });

  it("maps unreachable AI service to 503 AI_UNAVAILABLE and forwards X-Request-Id", async () => {
    const origUrl = process.env.AI_SERVICE_URL;
    process.env.AI_SERVICE_URL = "http://127.0.0.1:59999";

    const accessToken = await signAccessToken({
      sub: "test-user-proxy",
      email: "proxy@example.com",
      role: "citizen",
      status: "active",
    });
    const { raw: csrf } = generateOpaqueToken(8);

    const req = new NextRequest("http://localhost:3000/api/v1/ai/analyze/tokens", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-token": csrf,
        "x-request-id": "req-proxy-test-123",
        cookie: `nexus_access=${accessToken}; nexus_csrf=${csrf}`,
      },
      body: JSON.stringify({ text: "Clean water in rural villages." }),
    });

    const res = await tokensProxyPOST(req);
    process.env.AI_SERVICE_URL = origUrl;

    expect(res.status).toBe(503);
    expect(res.headers.get("X-Request-Id")).toBe("req-proxy-test-123");
    const json = await res.json();
    expect(json.error.code).toBe("AI_UNAVAILABLE");
  });
});
