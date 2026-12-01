import "server-only";
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, notificationOptOuts, notifications, people, type NotifyEvent } from "@/db/schema";
import { emailConfigured, sendEmail } from "@/lib/email";
import { CHANNELS, EVENTS, type NotifyPrefs } from "@/lib/notify-options";
import { sendPush } from "@/lib/push";
import { emailHtml, emailText, fillTemplate, pushText, type TemplateShift, type Templates, withStarters } from "@/lib/notify-templates";
import { nowLocal } from "@/lib/time";
import { departmentName } from "@/lib/settings";
import { inQuietHours, PUSH_ANYWAY } from "@/lib/quiet-hours";

/** A person's notification settings: for each channel, the alerts that are on (all of them unless turned off). */
export async function notifyPrefs(personId: number): Promise<NotifyPrefs> {
  const db = await getDb();
  const off = await db.select().from(notificationOptOuts).where(eq(notificationOptOuts.personId, personId));
  const prefs = {} as NotifyPrefs;
  for (const c of CHANNELS) prefs[c.id] = EVENTS.map((e) => e.id).filter((e) => !off.some((o) => o.channel === c.id && o.event === e));
  return prefs;
}

/** Replaces one channel's alerts for a person. */
export async function setChannelPrefs(personId: number, channel: keyof NotifyPrefs, on: NotifyEvent[]) {
  const db = await getDb();
  const all = await db.select().from(notificationOptOuts).where(eq(notificationOptOuts.personId, personId));
  const keep = all.filter((o) => o.channel !== channel);
  const offs = [...keep, ...EVENTS.filter((e) => !on.includes(e.id)).map((e) => ({ personId, channel, event: e.id }))];
  await db.transaction(async (tx) => {
    await tx.delete(notificationOptOuts).where(eq(notificationOptOuts.personId, personId));
    if (offs.length) await tx.insert(notificationOptOuts).values(offs);
  });
}

const TEMPLATES_KEY = "notifyTemplates";
let cached: { at: number; templates: Templates } | undefined;

/** Admin settings › Notifications wording for each alert, over the starters. */
export async function notifyTemplates(): Promise<Templates> {
  if (cached && Date.now() - cached.at < 30_000) return cached.templates;
  const db = await getDb();
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, TEMPLATES_KEY));
  let saved = null;
  try {
    saved = row ? JSON.parse(row.value) : null;
  } catch {}
  cached = { at: Date.now(), templates: withStarters(saved) };
  return cached.templates;
}

export async function saveNotifyTemplates(templates: Templates) {
  const db = await getDb();
  const value = JSON.stringify(templates);
  await db.insert(appSettings).values({ key: TEMPLATES_KEY, value }).onConflictDoUpdate({ target: appSettings.key, set: { value } });
  cached = undefined;
}

/**
 * Where a notification takes you when you tap it on the Notifications page (Dec 1 list, Jake): the page the item lives on.
 * A caller's own path wins; otherwise by what it's about. The one for a person's schedule is the signed-in My Schedule.
 */
export function itemPath(event: NotifyEvent, subject: string, path?: string): string {
  if (path) return path;
  if (/leave/i.test(subject)) return event === "leave_asked" ? "/leave" : "/my/leave";
  if (/swap/i.test(subject)) return "/";
  switch (event) {
    case "pickup":
    case "pickup_asked":
    case "released":
    case "running_late":
    case "clockout":
      return "/";
    case "availability_due":
      return "/availability";
    case "tardy":
    case "tardy_admin":
    case "birthday":
    case "birthday_wish":
    case "achievement":
      return "/";
    case "cert_expiring":
      return "/profile";
    default:
      return "/my";
  }
}

const link = (path?: string) => (process.env.APP_URL && path ? `${process.env.APP_URL.replace(/\/$/, "")}${path}` : null);

/**
 * Tells one person about something: always in the app (My schedule), and by
 * email and push for the channels where they have this alert on.
 * Returns which channels it goes out on (email and push are sent right after the reply).
 */
export async function notify(
  personId: number,
  event: NotifyEvent,
  message: { subject: string; text: string; path?: string; shifts?: TemplateShift[]; sender?: string; starts?: string; tag?: string },
) {
  const db = await getDb();
  const [person] = await db.select().from(people).where(eq(people.id, personId));
  if (!person?.active || !person.approved) return { email: false, push: false };
  const prefs = await notifyPrefs(personId);
  const path = message.path ?? `/my/${person.scheduleToken}`;
  const url = link(path);
  const wants = (c: keyof NotifyPrefs) => prefs[c].includes(event);

  const [note] = await db
    .insert(notifications)
    .values({ personId, message: `${message.subject}\n${message.text}`, createdAt: nowLocal(), path: itemPath(event, message.subject, message.path) })
    .returning();
  // The department's wording for this alert (Admin settings › Notifications), filled in for this person.
  const [template, department] = await Promise.all([notifyTemplates().then((t) => t[event]), departmentName()]);
  const fill = (text: string) =>
    fillTemplate(text, {
      firstName: person.firstName,
      lastName: person.lastName,
      sender: message.sender ?? department ?? "CallTime",
      title: message.subject,
      details: message.text,
      link: url ?? "",
      shifts: message.shifts,
      starts: message.starts,
    });
  const body = fill(template.body);
  // Quiet Hours (Jake, 2026-11-17): no push overnight unless it's about a shift now; it goes by email instead.
  const quiet = !PUSH_ANYWAY.includes(event) && inQuietHours(nowLocal().slice(11, 16), person.quietFrom, person.quietTo);
  const byEmail = wants("email") || (quiet && wants("push"));
  const byPush = wants("push") && !quiet;
  // Email and push go out after the reply (Nov 27 list, Jake): sending them inside the action made
  // Approve, Release, Leave and Publish take 4 to 9 seconds and sometimes time out after saving.
  // The in-app notification above is already saved, so the person's Notifications page has it now.
  const deliver = async () => {
    const [email] = await Promise.all([
      byEmail ? sendEmail(person.email, pushText(fill(template.subject)).split("\n")[0], emailText(body), { html: emailHtml(body) }) : false,
      byPush
        ? sendPush(personId, {
            title: pushText(fill(template.pushTitle)),
            body: pushText(fill(template.pushBody)).slice(0, 1000),
            url: path,
            tag: message.tag,
          }).then((n) => n > 0)
        : false,
    ]);
    if (email) await db.update(notifications).set({ emailedAt: nowLocal() }).where(eq(notifications.id, note.id));
  };
  if (!laterDelivery(deliver)) await deliver();
  return { email: byEmail && emailConfigured(), push: byPush };
}

/**
 * Runs `deliver` after the response has gone out (Next's after()). Returns false outside a
 * request (timed jobs, tests), where the caller sends right away instead.
 */
function laterDelivery(deliver: () => Promise<void>) {
  if (process.env.NOTIFY_INLINE === "1") return false;
  try {
    after(() => deliver().catch((e) => console.error("Notification delivery failed:", e)));
    return true;
  } catch {
    return false;
  }
}

/**
 * Tells every active administrator about something waiting on them (Jake, 2026-10-21):
 * released shifts, pickup requests, leave requests and poll results. Whoever did it
 * isn't told about their own request. Links to the Dashboard, where the request buttons are.
 */
export async function notifyAdmins(
  event: NotifyEvent,
  message: { subject: string; text: string; path?: string; shifts?: TemplateShift[]; sender?: string },
  exceptId?: number,
) {
  const db = await getDb();
  const admins = await db
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.role, "admin"), eq(people.active, true)));
  let emailed = 0;
  for (const a of admins) {
    if (a.id === exceptId) continue;
    if ((await notify(a.id, event, { path: "/", ...message })).email) emailed++;
  }
  return emailed;
}
