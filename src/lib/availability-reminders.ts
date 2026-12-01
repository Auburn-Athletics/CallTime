import "server-only";
import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, availabilitySlots, people } from "@/db/schema";
import { features } from "@/lib/features";
import { notify } from "@/lib/notify";
import { availabilityDueDates } from "@/lib/settings";
import { dueMonths } from "@/lib/due-months";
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
 * administrators or full-time staff) with no one-off entry on a day in that month.
 *
 * Repeating entries (a class schedule) never count, even new or edited ones (Jake, 2026-11-17),
 * so someone whose only entries repeat is still reminded. A one-off entry in the month counts
 * whenever it was put in, so putting it in early counts. Released-shift notes the app adds on its
 * own don't count unless the person edited them.
 */
export async function missingAvailability(month: string) {
  const db = await getDb();
  const staff = await db
    .select({ id: people.id, firstName: people.firstName })
    .from(people)
    .where(and(eq(people.active, true), eq(people.approved, true), isNull(people.removedAt), ne(people.role, "admin"), ne(people.type, "full_time")));
  if (!staff.length) return [];
  const done = await putInFor(month);
  return staff.filter((p) => !done.has(p.id));
}

/** Who has a one-off entry (not a repeat, not an untouched released-shift note) on a day in `month`. */
async function putInFor(month: string, personId?: number) {
  const db = await getDb();
  const first = `${month}-01`;
  const last = lastDayOf(month);
  const slots = await db
    .select({
      personId: availabilitySlots.personId,
    })
    .from(availabilitySlots)
    .where(
      and(
        eq(availabilitySlots.repeatDays, ""),
        personId ? eq(availabilitySlots.personId, personId) : undefined,
        sql`${availabilitySlots.startDay} between ${first} and ${last}`,
        or(
          isNull(availabilitySlots.notes),
          sql`${availabilitySlots.notes} not like 'Released shift:%'`,
          sql`${availabilitySlots.updatedAt} is not null`,
        ),
      ),
    );
  return new Set(slots.map((s) => s.personId));
}

/**
 * The next month's availability due date for one person, and whether they've put it in (Jake, 2026-11-26:
 * the Availability page shows it). Null when due dates are off, no month has a date set, or the person
 * isn't asked for availability (administrators and full-time staff).
 */
export async function availabilityDueFor(person: { id: number; role: string; type: string }, day: string) {
  const f = features();
  if (!f.availability || !f.availabilityDue || person.role === "admin" || person.type === "full_time") return null;
  const dates = await availabilityDueDates();
  const month = dueMonths(dates, day).find((m) => dates[m]);
  if (!month) return null;
  const done = (await putInFor(month, person.id)).has(person.id);
  const daysLeft = daysBetween(day, dates[month]);
  return {
    month,
    monthName: monthName(month).split(" ")[0],
    due: dates[month],
    dueText: formatDay(`${dates[month]} 00:00:00`),
    done,
    // Said the same way everywhere it shows (Dec 1 list, Jake: define the due date clearly): the day, how long is left,
    // and that it means the end of that day.
    daysLeft,
    countdown:
      daysLeft < 0
        ? `${-daysLeft === 1 ? "1 day" : `${-daysLeft} days`} overdue`
        : daysLeft === 0
          ? "due today"
          : daysLeft === 1
            ? "1 day left"
            : `${daysLeft} days left`,
  };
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
    for (const p of await missingAvailability(month)) {
      await notify(p.id, "availability_due", {
        subject: `Your ${monthName(month)} availability is due ${when}`,
        text: `Please put in your availability for ${monthName(month)} by the end of the day on ${dueText}. Add the times you can't work on the Availability tab. If you can work any time that month, you can ignore this.`,
        path: "/availability",
        tag: `availability-due-${month}`,
      })
        .then(() => sent++)
        .catch((e) => console.error("Availability reminder failed:", e));
    }
  }
  return sent;
}
