import { rules } from "@/lib/rules";
import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, achievements, birthdayWishes } from "@/db/schema";
import { checkAchievements } from "@/lib/achievements";
import { birthdaysWithin } from "@/lib/data";
import { features } from "@/lib/features";
import { notify } from "@/lib/notify";
import { nowLocal, today } from "@/lib/time";

// Birthdays (Jake, 2026-10-27): a happy birthday push on the day, and a Wish Happy Birthday
// button on the Dashboard's birthday banner that counts toward birthday-wish achievements.

/** Birthday greetings go out from this hour, department time. */

/** Today's wishes for the Dashboard banner: whose birthdays this person already wished, and how many wished them. */
export async function wishesToday(personId: number, day = today()) {
  const db = await getDb();
  const year = Number(day.slice(0, 4));
  const [sent, received] = await Promise.all([
    db
      .select({ to: birthdayWishes.toPersonId })
      .from(birthdayWishes)
      .where(and(eq(birthdayWishes.fromPersonId, personId), eq(birthdayWishes.year, year))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(birthdayWishes)
      .where(and(eq(birthdayWishes.toPersonId, personId), eq(birthdayWishes.year, year))),
  ]);
  return { sentTo: sent.map((s) => s.to), received: received[0]?.n ?? 0 };
}

/**
 * Wishes a coworker happy birthday: only on their birthday, never yourself, once a year.
 * They're told who wished them, and the wisher's birthday-wish achievements are checked.
 */
export async function wishHappyBirthday(
  from: { id: number; firstName: string; name: string },
  toId: number,
): Promise<{ error?: string; ok?: string }> {
  if (!features().birthdays) return { error: "Birthdays are turned off." };
  if (toId === from.id) return { error: "You can't wish yourself a happy birthday here, but happy birthday!" };
  const day = today();
  // Only people who show their birthday to coworkers can be wished.
  const person = (await birthdaysWithin(day, 1, { shownOnly: true })).find((b) => b.id === toId);
  if (!person) return { error: "It isn't their birthday today." };
  const db = await getDb();
  const [row] = await db
    .insert(birthdayWishes)
    .values({ fromPersonId: from.id, toPersonId: toId, year: Number(day.slice(0, 4)), wishedAt: nowLocal() })
    .onConflictDoNothing()
    .returning();
  if (!row) return { ok: `You already wished ${person.firstName} a happy birthday.` };
  await notify(toId, "birthday_wish", {
    subject: `${from.firstName} wished you a happy birthday! 🎂`,
    text: `${from.name} wished you a happy birthday.`,
    path: "/",
    sender: from.name,
    tag: `birthday-wish-${row.id}`,
  }).catch((e) => console.error("Birthday wish notice failed:", e));
  const [hasRule] = await db
    .select({ id: achievements.id })
    .from(achievements)
    .where(and(eq(achievements.rule, "birthday_wishes"), eq(achievements.active, true)))
    .limit(1);
  if (hasRule) await checkAchievements({ force: true, rule: "birthday_wishes" }).catch((e) => console.error("Achievements failed:", e));
  return { ok: `You wished ${person.firstName} a happy birthday.` };
}

/**
 * The happy birthday greeting (Admin settings › Notifications › Message Templates), once a day
 * from 8 AM to everyone whose birthday it is. Each person turns it off in Profile › Notifications.
 */
export async function sendBirthdayGreetings(now = nowLocal()) {
  // Admin settings › Notifications can turn birthdays off (Jake, 2026-11-01).
  if (!features().birthdays || Number(now.slice(11, 13)) < rules().birthdayHour) return 0;
  const day = now.slice(0, 10);
  const db = await getDb();
  // Claimed first, so two runs at once don't both send.
  const [claimed] = await db
    .insert(appSettings)
    .values({ key: "birthdayGreetedOn", value: day })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: day }, setWhere: sql`${appSettings.value} < ${day}` })
    .returning();
  if (!claimed) return 0;
  let sent = 0;
  for (const b of await birthdaysWithin(day, 1)) {
    await notify(b.id, "birthday", {
      subject: `Happy birthday, ${b.firstName}!`,
      text: "Everyone hopes you have a great day.",
      path: "/",
      tag: `birthday-${day}`,
    })
      .then(() => sent++)
      .catch((e) => console.error("Birthday greeting failed:", e));
  }
  return sent;
}
