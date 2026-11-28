import { prisma } from "@/lib/db";

export type NotificationChannel = "email" | "push" | "telegram" | "whatsapp" | "in_app";

export interface DispatchNotificationInput {
  userId: string;
  eventType: string;
  templateKey: string;
  locale?: string;
  channels?: NotificationChannel[];
  /** Non-sensitive template params only (never raw problem text or contact details) */
  params?: Record<string, string | number>;
  quietHourNow?: number;
}

const TEMPLATES: Record<string, Record<string, string>> = {
  "problem.matched": {
    en: "New verified match candidates are ready for your challenge.",
    hi: "आपकी चुनौती के लिए नए सत्यापित मिलान उम्मीदवार तैयार हैं।",
    pa: "ਤੁਹਾਡੀ ਚੁਣੌਤੀ ਲਈ ਨਵੇਂ ਪ੍ਰਮਾਣਿਤ ਮੇਲ ਉਮੀਦਵਾਰ ਤਿਆਰ ਹਨ।",
  },
  "invitation.received": {
    en: "You received a collaboration invitation from {sender}.",
    hi: "आपको {sender} से सहयोग का निमंत्रण मिला है।",
    pa: "ਤੁਹਾਨੂੰ {sender} ਵੱਲੋਂ ਸਹਿਯੋਗ ਦਾ ਸੱਦਾ ਮਿਲਿਆ ਹੈ।",
  },
  "team.approved": {
    en: "Your team proposal has been approved.",
    hi: "आपका टीम प्रस्ताव स्वीकृत हो गया है।",
    pa: "ਤੁਹਾਡਾ ਟੀਮ ਪ੍ਰਸਤਾਵ ਮਨਜ਼ੂਰ ਹੋ ਗਿਆ ਹੈ।",
  },
};

export function renderNotificationTemplate(
  templateKey: string,
  locale = "en",
  params?: Record<string, string | number>
): string {
  const loc = locale === "hi" || locale === "pa" ? locale : "en";
  let tpl = TEMPLATES[templateKey]?.[loc] ?? TEMPLATES[templateKey]?.en ?? templateKey;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      tpl = tpl.replaceAll(`{${k}}`, String(v));
    }
  }
  return tpl;
}

export function isInQuietHours(hourUtc: number, quietHours: { start?: number; end?: number } | null): boolean {
  if (!quietHours || quietHours.start === undefined || quietHours.end === undefined) return false;
  const { start, end } = quietHours;
  if (start <= end) return hourUtc >= start && hourUtc < end;
  return hourUtc >= start || hourUtc < end;
}

export async function dispatchNotification(input: DispatchNotificationInput) {
  const channels = input.channels ?? ["in_app", "email"];
  const locale = input.locale ?? "en";
  const bodyText = renderNotificationTemplate(input.templateKey, locale, input.params);
  const results = [];

  for (const channel of channels) {
    const pref = await prisma.notificationPreference.findUnique({
      where: {
        userId_channel_eventType: {
          userId: input.userId,
          channel,
          eventType: input.eventType,
        },
      },
    });

    const disabled = pref ? !pref.enabled : false;
    const quiet =
      input.quietHourNow !== undefined &&
      pref?.quietHours &&
      isInQuietHours(input.quietHourNow, pref.quietHours as { start?: number; end?: number });

    const status = disabled || quiet ? "suppressed" : "queued";
    const row = await prisma.notificationsOutbox.create({
      data: {
        userId: input.userId,
        channel,
        templateKey: input.templateKey,
        locale,
        payload: { message: bodyText, eventType: input.eventType },
        status,
      },
    });
    results.push(row);
  }
  return results;
}
