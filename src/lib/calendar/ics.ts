/** RFC 5545 iCalendar (.ics) generator (Step 12.D7). */

export interface CalendarInviteInput {
  uid: string;
  title: string;
  description?: string;
  startsAtUtc: Date;
  endsAtUtc: Date;
  timezone?: string;
  locationOrLink?: string;
  method?: "REQUEST" | "CANCEL";
  sequence?: number;
}

function formatUtcStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

export function buildIcsContent(ev: CalendarInviteInput): string {
  const method = ev.method ?? "REQUEST";
  const status = method === "CANCEL" ? "CANCELLED" : "CONFIRMED";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NEXUS Match//Collaboration Platform//EN",
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:${ev.uid}`,
    `SEQUENCE:${ev.sequence ?? 0}`,
    `DTSTAMP:${formatUtcStamp(new Date())}`,
    `DTSTART:${formatUtcStamp(ev.startsAtUtc)}`,
    `DTEND:${formatUtcStamp(ev.endsAtUtc)}`,
    `SUMMARY:${escapeIcsText(ev.title)}`,
    `DESCRIPTION:${escapeIcsText(ev.description ?? "NEXUS Match collaboration session")}`,
    `STATUS:${status}`,
  ];
  if (ev.locationOrLink) {
    lines.push(`LOCATION:${escapeIcsText(ev.locationOrLink)}`);
  }
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
