import "server-only";
import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, availabilitySlots, people } from "@/db/schema";
import { features } from "@/lib/features";
import { notify } from "@/lib/notify";
import { availabilityDueDates } from "@/lib/settings";
import { addDays, dateLocale, formatDay, nowLocal } from "@/lib/time";

// Availability Reminders (Jake, 2026-11-18): 3 days and 1 day before a month's availability is due
// (Admin settings › Scheduling › Availability Due Dates), everyone who hasn't put in availability for
// that month yet gets a reminder by email and push. Runs with the other reminders (/api/cron/reminders).

/** How many days before the due date each reminder goes out. */
export const REMIND_DAYS_BEFORE = [3, 1] as const;
/** Reminders go out from this hour, department time, so nobody is woken up. */
const SEND_FROM_HOUR = 9;

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" });
const lastDayOf = (month: string) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return addDays(d.toISOString().slice(0, 10), -1);
};

/**
 * Who still needs to put in a month's availability: active employees and schedulers (not
 * administrators or full-time staff) with nothing added or changed for that month this round.
 *
 * Something counts when it falls in the month and either starts in the month (whenever it was
 * entered, so putting it in early counts) or was added or edited since the previous month's due
 * date. A repeating class schedule from months ago that nobody touched doesn't count, so the
 * reminder still goes out. Released-shift notes the app adds on its own don't count either.
 */
export async function missingAvailability(month: string, dates: Record<string, string>) {
  const db = await getDb();
  const due = dates[month];
  const first = `${month}-01`;
  const last = lastDayOf(month);
  const earlier = Object.keys(dates)
    .filter((m) => m < month && dates[m] < due)
    .sort()
    .at(-1);
  const since = `${earlier ? addDays(dates[earlier], 1) : addDays(due, -30)} 00:00:00`;

  const staff = await db
    .select({ id: people.id, firstName: people.firstName })
    .from(people)
    .where(and(eq(people.active, true), eq(people.approved, true), isNull(people.removedAt), ne(people.role, "admin"), ne(people.type, "full_time")));
  if (!staff.length) return [];

  const slots = await db
    .select({
      personId: availabilitySlots.personId,
      startDay: availabilitySlots.startDay,
      repeatDays: availabilitySlots.repeatDays,
      untilDay: availabilitySlots.untilDay,
      createdAt: availabilitySlots.createdAt,
      updatedAt: availabilitySlots.updatedAt,
    })
    .from(availabilitySlots)
    .where(
      and(
        sql`${availabilitySlots.startDay} <= ${last}`,
        or(
          isNull(availabilitySlots.notes),
          sql`${availabilitySlots.notes} not like 'Released shift:%'`,
          sql`${availabilitySlots.updatedAt} is not null`,
        ),
      ),
    );
  const done = new Set<number>();
  for (const s of slots) {
    const end = s.repeatDays ? (s.untilDay ?? "9999-12-31") : s.startDay;
    if (end < first) continue;
    const startsInMonth = s.startDay >= first;
    const touched = s.createdAt >= since || (s.updatedAt != null && s.updatedAt >= since);
    if (startsInMonth || touched) done.add(s.personId);
  }
  return staff.filter((p) => !done.has(p.id));
}

/**
 * Sends the reminders due today, once each: for every month whose availability is due in 3 days
 * or in 1 day. Claimed in app_settings first (by month, due date and days left), so two runs at once
 * don't both send, and moving a due date sends the new date's reminders. Returns how many went out.
 */
export async function sendAvailabilityReminders(now = nowLocal()) {
  const f = features();
  if (!f.availability || !f.availabilityDue || !f.availabilityReminders) return 0;
  if (Number(now.slice(11, 13)) < SEND_FROM_HOUR) return 0;
  const day = now.slice(0, 10);
  const dates = await availabilityDueDates();
  const db = await getDb();
  let sent = 0;
  for (const [month, due] of Object.entries(dates)) {
    const left = daysBetween(day, due);
    if (!(REMIND_DAYS_BEFORE as readonly number[]).includes(left)) continue;
    const [claimed] = await db
      .insert(appSettings)
      .values({ key: `availabilityReminder:${month}:${due}:${left}`, value: now })
      .onConflictDoNothing()
      .returning();
    if (!claimed) continue;
    const when = left === 1 ? "tomorrow" : `in ${left} days`;
    const dueText = formatDay(`${due} 00:00:00`);
    for (const p of await missingAvailability(month, dates)) {
      await notify(p.id, "availability_due", {
        subject: `Your ${monthName(month)} availability is due ${when}`,
        text: `Please put in your availability for ${monthName(month)} by ${dueText}. Add the times you can't work on the Availability tab. If you can work any time that month, you can ignore this.`,
        path: "/availability",
        tag: `availability-due-${month}`,
      })
        .then(() => sent++)
        .catch((e) => console.error("Availability reminder failed:", e));
    }
  }
  return sent;
}
