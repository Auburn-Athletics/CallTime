"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { notifyChannel, notifyEvent, people, pushSubscriptions } from "@/db/schema";
import { setChannelPrefs } from "@/lib/notify";
import { currentPerson } from "@/lib/session";
import { nowLocal } from "@/lib/time";

type Result = { error?: string; ok?: string } | null;

async function me() {
  const person = await currentPerson();
  if (!person) throw new Error("Sign in first.");
  return person;
}

/** Saves which alerts one channel (text, email or push) sends. No alerts turns the channel off. */
export async function saveChannelPrefs(_prev: Result, form: FormData): Promise<Result> {
  const person = await me();
  const channel = z.enum(notifyChannel.enumValues).parse(form.get("channel"));
  const on = form.getAll("events").map((e) => z.enum(notifyEvent.enumValues).parse(e));
  if (channel === "sms" && on.length && !(person.phone ?? "").replace(/\D/g, "")) return { error: "Add a phone number to your profile to get texts." };
  await setChannelPrefs(person.id, channel, on);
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
