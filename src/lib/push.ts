import "server-only";
import { isDemo } from "@/lib/demo-mode";
import { eq } from "drizzle-orm";
import webpush from "web-push";
import { getDb } from "@/db";
import { appSettings, pushSubscriptions } from "@/db/schema";
import { decryptSecret, encryptSecret, isEncrypted } from "@/lib/secret-box";

// Web push. The VAPID keys come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, or
// are made once and kept in app_settings so subscriptions keep working.

let keys: { publicKey: string; privateKey: string } | undefined;

export async function vapidKeys() {
  if (keys) return keys;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return (keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY });
  }
  // Kept encrypted (security review, 2026-11-18; src/lib/secret-box.ts). Keys saved before that are
  // encrypted the first time they're read.
  const db = await getDb();
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "vapidKeys"));
  if (row) {
    if (!isEncrypted(row.value))
      await db
        .update(appSettings)
        .set({ value: encryptSecret(row.value) })
        .where(eq(appSettings.key, "vapidKeys"));
    try {
      return (keys = JSON.parse(decryptSecret(row.value)));
    } catch {
      // The encryption key changed: old devices have to turn push on again with new keys.
      console.error("The saved push keys can't be decrypted (SETTINGS_ENCRYPTION_KEY or SESSION_SECRET changed?); making new ones.");
      await db.delete(appSettings).where(eq(appSettings.key, "vapidKeys"));
    }
  }
  const made = webpush.generateVAPIDKeys();
  await db
    .insert(appSettings)
    .values({ key: "vapidKeys", value: encryptSecret(JSON.stringify(made)) })
    .onConflictDoNothing();
  const [saved] = await db.select().from(appSettings).where(eq(appSettings.key, "vapidKeys"));
  return (keys = JSON.parse(decryptSecret(saved.value)));
}

/** Sends to every device the person turned push on for. Returns how many got it; dead subscriptions are removed. */
/** tag: a later push with the same tag replaces this one (a shift's 60-minute reminder replaces its 24-hour one). */
export type PushPayload = { title: string; body: string; url?: string; tag?: string };

export async function sendPush(personId: number, payload: PushPayload) {
  return (await sendPushReport(personId, payload)).sent;
}

/** sendPush, also saying how many devices were tried and why any failed (for Send Me a Test). */
export async function sendPushReport(personId: number, payload: PushPayload) {
  const report = { devices: 0, sent: 0, failures: [] as string[] };
  if (isDemo()) return report; // the demo site sends no notifications
  const db = await getDb();
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.personId, personId));
  report.devices = subs.length;
  if (!subs.length) return report;
  const { publicKey, privateKey } = await vapidKeys();
  const subject = process.env.APP_URL?.startsWith("https") ? process.env.APP_URL : `mailto:${process.env.EMAIL_FROM ?? "admin@example.com"}`;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
        vapidDetails: { subject, publicKey, privateKey },
        TTL: 3600,
        urgency: "high",
      });
      report.sent++;
    } catch (e) {
      const { statusCode: status, body } = e as { statusCode?: number; body?: string };
      const service = new URL(s.endpoint).hostname.includes("apple")
        ? "Apple"
        : new URL(s.endpoint).hostname.includes("google")
          ? "Google"
          : "The push service";
      report.failures.push(
        status === 404 || status === 410
          ? `${service} says one device's push is no longer valid, so it was removed. Turn push on again on that device.`
          : `${service} refused it (${status ?? "no answer"}${body ? `: ${body.slice(0, 120)}` : ""}).`,
      );
      if (status === 404 || status === 410) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
      else console.error("Push failed:", status, body ?? (e as Error).message);
    }
  }
  return report;
}
