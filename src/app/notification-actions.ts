"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { notifyEvent, people, pushSubscriptions } from "@/db/schema";
import { notifyPrefs, setChannelPrefs } from "@/lib/notify";
import { eventsFor } from "@/lib/notify-options";
import { currentPerson } from "@/lib/session";
import { nowLocal } from "@/lib/time";
import { audit } from "@/lib/audit";
import { listPeople } from "@/lib/data";
import { isDemo } from "@/lib/demo-mode";
import { sendEmail } from "@/lib/email";
import { isAdmin, viewer } from "@/lib/permissions";
import { sendPushReport } from "@/lib/push";
import { isHm } from "@/lib/quiet-hours";

type Result = { error?: string; ok?: string } | null;

async function me() {
  const person = await currentPerson();
  if (!person) throw new Error("Sign in first.");
  return person;
}

/** Saves which alerts one channel (text, email or push) sends. No alerts turns the channel off. */
export async function saveChannelPrefs(_prev: Result, form: FormData): Promise<Result> {
  const person = await me();
  const channel = z.enum(["email", "push"]).parse(form.get("channel"));
  const picked = form.getAll("events").map((e) => z.enum(notifyEvent.enumValues).parse(e));
  // Alerts this person doesn't see (administrators' ones, for everyone else) keep their setting.
  const shown = new Set(eventsFor(isAdmin(person)).map((e) => e.id));
  const kept = (await notifyPrefs(person.id))[channel].filter((e) => !shown.has(e));
  await setChannelPrefs(person.id, channel, [...picked.filter((e) => shown.has(e)), ...kept]);
  await markNotificationsSet();
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Records that they've seen their notification settings, so the first-sign-in step doesn't come back. */
export async function markNotificationsSet() {
  const person = await me();
  if (person.notificationsSetAt) return;
  const db = await getDb();
  await db.update(people).set({ notificationsSetAt: nowLocal() }).where(eq(people.id, person.id));
}

const subscription = z.object({ endpoint: z.string().url().max(2000), keys: z.object({ p256dh: z.string().max(500), auth: z.string().max(500) }) });

/** This device's push subscription, after the browser asked permission. */
export async function savePushSubscription(input: unknown) {
  const person = await me();
  const sub = subscription.parse(input);
  const db = await getDb();
  await db
    .insert(pushSubscriptions)
    .values({ personId: person.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, createdAt: nowLocal() })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { personId: person.id, p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
  return { ok: true };
}

export async function removePushSubscription(endpoint: string) {
  const person = await me();
  const db = await getDb();
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.personId, person.id), eq(pushSubscriptions.endpoint, endpoint)));
}

/** Finishes the first-sign-in step and goes on to where they were headed. */
export async function finishNotificationSetup(form: FormData) {
  await markNotificationsSet();
  const next = String(form.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

/**
 * Send Me a Test (Jake, 2026-10-19): an email and a push to every device the
 * person turned push on for, whatever alerts they picked, so they can see both work.
 */
export async function sendTestNotification(): Promise<Result> {
  const person = await me();
  if (isDemo()) return { ok: "The demo site doesn't send notifications. On your own site this sends you a test email and push." };
  const subject = "CallTime test notification";
  const text = "If you're reading this, CallTime can reach you here.";
  const [email, push] = await Promise.all([
    sendEmail(person.email, subject, text),
    sendPushReport(person.id, { title: subject, body: text, url: "/profile#notifications" }),
  ]);
  const devices = (n: number) => `${n} ${n === 1 ? "device" : "devices"}`;
  const parts = [
    email ? `Test email sent to ${person.email}.` : person.email ? "The test email couldn't be sent." : "There's no email address on your profile.",
    !push.devices
      ? "No device has push turned on yet."
      : push.sent
        ? `Push sent to ${devices(push.sent)}.`
        : `Push couldn't be sent to your ${devices(push.devices)}.`,
    ...push.failures,
  ];
  return email && !push.failures.length ? { ok: parts.join(" ") } : { error: parts.join(" ") };
}

/** Reports › Notifications: emails each active employee without push the steps to turn it on. Administrators only. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- useActionState passes the last result first
export async function emailPushSetupSteps(_prev: Result): Promise<Result> {
  if (!isAdmin(await viewer())) return { error: "Only administrators can send these." };
  if (isDemo()) return { ok: "The demo site doesn't send email. On your own site this emails everyone the steps." };
  const db = await getDb();
  const withPush = new Set((await db.select({ personId: pushSubscriptions.personId }).from(pushSubscriptions)).map((s) => s.personId));
  const to = (await listPeople()).filter((p) => p.email && !withPush.has(p.id));
  const base = process.env.APP_URL?.replace(/\/$/, "") ?? "";
  const text = [
    "CallTime can send you a notification on your phone when the schedule is posted, when your shifts change, before your shifts start and when a shift is up for pick up.",
    "",
    "To turn it on:",
    "iPhone: open CallTime in Safari, tap Share, then Add to Home Screen. Open CallTime from that new icon, sign in, then go to Profile > Notifications and turn on Push notification.",
    "Android or computer: open CallTime, go to Profile > Notifications and turn on Push notification, then tap Allow.",
    "",
    "Then tap Send Me a Test to check it works. Do this on each phone or computer you want notifications on.",
    ...(base ? ["", `Or let CallTime walk you through it: ${base}/welcome`] : []),
  ].join("\n");
  let sent = 0;
  for (const p of to) if (await sendEmail(p.email, "Turn on CallTime notifications", text)) sent++;
  await audit("notifications.setup_steps", `Emailed push notification setup steps to ${sent} ${sent === 1 ? "employee" : "employees"}.`);
  return sent ? { ok: `Sent to ${sent} ${sent === 1 ? "employee" : "employees"}.` } : { error: "No emails could be sent. Check the email settings." };
}

/** Profile › Notifications › Quiet Hours (Jake, 2026-11-17): no push between two times, or off. */
export async function saveQuietHours(_prev: Result, form: FormData): Promise<Result> {
  const person = await me();
  const on = form.get("on") === "on";
  const from = String(form.get("from") ?? "");
  const to = String(form.get("to") ?? "");
  if (on && (!isHm(from) || !isHm(to))) return { error: "Pick when quiet hours start and end." };
  if (on && from === to) return { error: "Quiet hours need a different start and end." };
  const db = await getDb();
  await db
    .update(people)
    .set(on ? { quietFrom: from, quietTo: to } : { quietFrom: null, quietTo: null })
    .where(eq(people.id, person.id));
  revalidatePath("/profile");
  return { ok: on ? "Saved. Push waits during quiet hours; shift reminders still come through." : "Saved. Quiet hours are off." };
}
