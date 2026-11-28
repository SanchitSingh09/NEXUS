import { NextResponse } from "next/server";

const startMs = Date.now();

export async function GET() {
  const uptimeS = Math.floor((Date.now() - startMs) / 1000);
  const body = [
    "# HELP nexus_web_uptime_seconds Uptime of the Next.js web/API process",
    "# TYPE nexus_web_uptime_seconds gauge",
    `nexus_web_uptime_seconds ${uptimeS}`,
  ].join("\n");

  return new NextResponse(body + "\n", {
    status: 200,
    headers: { "Content-Type": "text/plain; version=0.0.4" },
  });
}
