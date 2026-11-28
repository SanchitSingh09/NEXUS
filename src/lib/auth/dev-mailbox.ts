export type DevEmailMessage = {
  id: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  sentAt: string;
};

const globalForMailbox = globalThis as unknown as {
  devMailbox: DevEmailMessage[] | undefined;
};

const devMailbox = globalForMailbox.devMailbox ?? [];
if (process.env.NODE_ENV !== "production") {
  globalForMailbox.devMailbox = devMailbox;
}

export function pushDevEmail(msg: Omit<DevEmailMessage, "id" | "sentAt">) {
  devMailbox.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...msg,
    sentAt: new Date().toISOString(),
  });
  if (devMailbox.length > 50) {
    devMailbox.length = 50;
  }
}

export function getDevEmails(): DevEmailMessage[] {
  return [...devMailbox];
}
