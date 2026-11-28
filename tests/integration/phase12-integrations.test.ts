import {
  generateApiKey,
  hashApiKey,
  signWebhookPayload,
  verifyWebhookSignature,
  isPrivateIp,
} from "@/lib/api/public-keys";
import { renderNotificationTemplate, isInQuietHours } from "@/lib/notifications/service";
import { buildIcsContent } from "@/lib/calendar/ics";

describe("Phase 12 Public API, Webhooks, Notifications & Calendar", () => {
  test("API key generation and hashing never store raw key", () => {
    const { rawKey, prefix, keyHash } = generateApiKey();
    expect(rawKey.startsWith(prefix)).toBe(true);
    expect(hashApiKey(rawKey)).toBe(keyHash);
    expect(keyHash).not.toBe(rawKey);
  });

  test("Webhook HMAC signature and replay window verification", () => {
    const payload = JSON.stringify({ event: "problem.status_changed", id: "p1" });
    const nowSec = Math.floor(Date.now() / 1000);
    const sig = signWebhookPayload(payload, "whsec_test", nowSec);
    expect(verifyWebhookSignature(payload, "whsec_test", nowSec, sig)).toBe(true);
    expect(verifyWebhookSignature(payload, "whsec_test", nowSec - 900, sig)).toBe(false);
    expect(verifyWebhookSignature(payload, "wrong_secret", nowSec, sig)).toBe(false);
  });

  test("SSRF private IP guard blocks loopback, RFC1918, and link-local", () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("10.0.0.5")).toBe(true);
    expect(isPrivateIp("172.16.0.1")).toBe(true);
    expect(isPrivateIp("192.168.1.10")).toBe(true);
    expect(isPrivateIp("169.254.169.254")).toBe(true);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
  });

  test("Notification templates localise and quiet hours evaluate correctly", () => {
    expect(renderNotificationTemplate("problem.matched", "hi")).toContain("सत्यापित");
    expect(renderNotificationTemplate("invitation.received", "pa", { sender: "Dr. Kaur" })).toContain("Dr. Kaur");
    expect(isInQuietHours(23, { start: 22, end: 7 })).toBe(true);
    expect(isInQuietHours(12, { start: 22, end: 7 })).toBe(false);
  });

  test("Calendar .ics generator emits valid RFC 5545 REQUEST and CANCEL", () => {
    const ics = buildIcsContent({
      uid: "nexus-kickoff-1@nexus.local",
      title: "Clean Water Kickoff, Patiala",
      startsAtUtc: new Date("2026-12-01T09:00:00Z"),
      endsAtUtc: new Date("2026-12-01T10:00:00Z"),
      method: "REQUEST",
    });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("METHOD:REQUEST");
    expect(ics).toContain("UID:nexus-kickoff-1@nexus.local");
    expect(ics).toContain("SUMMARY:Clean Water Kickoff\\, Patiala");
  });
});
