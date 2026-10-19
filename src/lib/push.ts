import "server-only";
import { isDemo } from "@/lib/demo-mode";
import { eq } from "drizzle-orm";
import webpush from "web-push";
import { getDb } from "@/db";
import { appSettings, pushSubscriptions } from "@/db/schema";

// Web push. The VAPID keys come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, or
// are made once and kept in app_settings so subscriptions keep working.

let keys: { publicKey: string; privateKey: string } | undefined;

export async function vapidKeys() {
  if (keys) return keys;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return (keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY });
  }
  const db = await getDb();
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "vapidKeys"));
  if (row) return (keys = JSON.parse(row.value));
  const made = webpush.generateVAPIDKeys();
  await db
    .insert(appSettings)
    .values({ key: "vapidKeys", value: JSON.stringify(made) })
    .onConflictDoNothing();
  const [saved] = await db.select().from(appSettings).where(eq(appSettings.key, "vapidKeys"));
  return (keys = JSON.parse(saved.value));
}

/** Sends to every device the person turned push on for. Returns how many got it; dead subscriptions are removed. */
export async function sendPush(personId: number, payload: { title: string; body: string; url?: string }) {
  if (isDemo()) return 0; // the demo site sends no notifications
  const db = await getDb();
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.personId, personId));
  if (!subs.length) return 0;
  const { publicKey, privateKey } = await vapidKeys();
  const subject = process.env.APP_URL?.startsWith("https") ? process.env.APP_URL : `mailto:${process.env.EMAIL_FROM ?? "admin@example.com"}`;
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
        vapidDetails: { subject, publicKey, privateKey },
        TTL: 3600,
      });
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
      else console.error("Push failed:", status, (e as Error).message);
    }
  }
  return sent;
}
