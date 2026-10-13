import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { notificationOptOuts, notifications, people, type NotifyChannel, type NotifyEvent } from "@/db/schema";
import { sendEmail } from "@/lib/email";
import { CHANNELS, EVENTS, type NotifyPrefs } from "@/lib/notify-options";
import { sendPush } from "@/lib/push";
import { sendText } from "@/lib/sms";
import { nowLocal } from "@/lib/time";

/** A person's notification settings: for each channel, the alerts that are on (all of them unless turned off). */
export async function notifyPrefs(personId: number): Promise<NotifyPrefs> {
  const db = await getDb();
  const off = await db.select().from(notificationOptOuts).where(eq(notificationOptOuts.personId, personId));
  const prefs = {} as NotifyPrefs;
  for (const c of CHANNELS) prefs[c.id] = EVENTS.map((e) => e.id).filter((e) => !off.some((o) => o.channel === c.id && o.event === e));
  return prefs;
}

/** Replaces one channel's alerts for a person. */
export async function setChannelPrefs(personId: number, channel: NotifyChannel, on: NotifyEvent[]) {
  const db = await getDb();
  const all = await db.select().from(notificationOptOuts).where(eq(notificationOptOuts.personId, personId));
  const keep = all.filter((o) => o.channel !== channel);
  await db.delete(notificationOptOuts).where(eq(notificationOptOuts.personId, personId));
  const offs = [...keep, ...EVENTS.filter((e) => !on.includes(e.id)).map((e) => ({ personId, channel, event: e.id }))];
  if (offs.length) await db.insert(notificationOptOuts).values(offs);
}

const link = (path?: string) => (process.env.APP_URL && path ? `${process.env.APP_URL.replace(/\/$/, "")}${path}` : null);

/**
 * Tells one person about something: always in the app (My schedule), and by
 * text, email and push for the channels where they have this alert on.
 * Returns which channels actually went out.
 */
export async function notify(personId: number, event: NotifyEvent, message: { subject: string; text: string; path?: string }) {
  const db = await getDb();
  const [person] = await db.select().from(people).where(eq(people.id, personId));
  if (!person?.active || !person.approved) return { email: false, sms: false, push: false };
  const prefs = await notifyPrefs(personId);
  const path = message.path ?? `/my/${person.scheduleToken}`;
  const url = link(path);
  const wants = (c: NotifyChannel) => prefs[c].includes(event);

  const [note] = await db.insert(notifications).values({ personId, message: `${message.subject}\n${message.text}`, createdAt: nowLocal() }).returning();
  const [email, sms, push] = await Promise.all([
    wants("email") ? sendEmail(person.email, message.subject, url ? `${message.text}\n\nOpen the scheduler: ${url}` : message.text) : false,
    wants("sms") ? sendText(person.phone, `${message.subject}: ${message.text}${url ? ` ${url}` : ""}`) : false,
    wants("push") ? sendPush(personId, { title: message.subject, body: message.text, url: path }).then((n) => n > 0) : false,
  ]);
  if (email) await db.update(notifications).set({ emailedAt: nowLocal() }).where(eq(notifications.id, note.id));
  return { email, sms, push };
}
