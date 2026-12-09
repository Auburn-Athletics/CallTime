import "server-only";
import { and, eq, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { events, people, positions, shifts, timePunches } from "@/db/schema";
import { inDepartment } from "@/lib/department";
import { features } from "@/lib/features";
import { workedHours } from "@/lib/clock";
import { personLimit, weeklyLimits } from "@/lib/settings";
import { rules } from "@/lib/rules";
import { addDays, dayKey, formatTime, hoursBetween, isRepeatedTime, nowLocal, today, weekStart } from "@/lib/time";
import { hoursOver40, overtimeAfter } from "@/lib/pay-period";
import { clocksIn } from "@/lib/employee-types";
import { listPeople } from "./catalog";
import { punchesBetween } from "./punches";

/** One thing to fix before payroll: who, when, and what it's about. */
export type PayrollIssue = { personId: number; name: string; day: string; detail: string };

/** A kind of problem, with every case of it in the pay period and where to fix it. */
export type PayrollCheck = {
  id: "open" | "unapproved" | "noclock" | "over" | "late" | "overlap" | "dst" | "overtime";
  title: string;
  /** What to do about it, one short sentence. */
  fix: string;
  href: string;
  linkLabel: string;
  items: PayrollIssue[];
  /** Time sheets here that match their shift within MATCH_MINUTES both ends, approvable from the list (walkthrough, Dec 7). */
  matching?: number[];
};

/** How close a clock-in and clock-out must be to the shift's times to approve straight from Fix Before Payroll. */
export const MATCH_MINUTES = 5;

/** Minutes between two times, either way round. */
const apart = (a: string, b: string) => Math.max(hoursBetween(a, b), hoursBetween(b, a)) * 60;

/** Whether a finished time sheet matches its shift: in and out each within MATCH_MINUTES of the scheduled times. */
export const matchesShift = (p: { clockIn: string; clockOut: string | null; shiftStart: string | null; shiftEnd: string | null }) =>
  !!p.clockOut && !!p.shiftStart && !!p.shiftEnd && apart(p.shiftStart, p.clockIn) <= MATCH_MINUTES && apart(p.shiftEnd, p.clockOut) <= MATCH_MINUTES;

const nameOf = (p: { firstName: string; lastName: string }) => `${p.lastName}, ${p.firstName}`;

/**
 * Fix Before Payroll (Jake, 2026-11-13, from the UKG review): everything in a pay period
 * that would make the hours sent to payroll wrong, gathered in one list on Pay Period.
 * - Still clocked in: a clock-in from an earlier day with no clock-out.
 * - Not approved: finished time sheets nobody has approved.
 * - No clock-in: a published shift that has ended with no clock-in for it and isn't marked a
 *   no-show or excused (linear and football pay from the schedule, so a missed game would still be paid).
 * - Over the weekly hour limit: hours actually worked in a week above the person's limit.
 * - Clocked in late: in the Late Clock-Ins range, so the hours may need a look.
 * - Overlapping time: two of one person's clock-ins that overlap (one still open runs until now), so hours count twice.
 * - Repeated daylight-saving hour: a time typed by hand between 1 and 2 AM on the night clocks fall back, which
 *   is read as the first time through; it may have been the second.
 * - Over 40 hours a week: shown for payroll to look at; pay isn't changed (security review, 2026-11-18).
 * `from` is the first day, `end` the day after the last.
 */
export async function payrollChecks(from: string, end: string): Promise<PayrollCheck[]> {
  if (!features().clockIn) return [];
  const db = await getDb();
  const now = nowLocal();
  const day = today();
  const [punches, open, staff, limits, ended] = await Promise.all([
    punchesBetween(from, end),
    punchesBetween(from, end < day ? end : day, { includeOpen: true }).then((ps) => ps.filter((p) => !p.clockOut)),
    listPeople({ includeInactive: true }),
    weeklyLimits(),
    db
      .select({
        id: shifts.id,
        personId: shifts.personId,
        startsAt: shifts.startsAt,
        firstName: people.firstName,
        lastName: people.lastName,
        title: events.title,
        positionName: positions.name,
      })
      .from(shifts)
      .innerJoin(events, eq(events.id, shifts.eventId))
      .innerJoin(people, eq(people.id, shifts.personId))
      .innerJoin(positions, eq(positions.id, shifts.positionId))
      .where(
        and(
          gte(shifts.startsAt, `${from} 00:00:00`),
          lt(shifts.startsAt, `${end} 00:00:00`),
          lt(shifts.endsAt, now),
          isNotNull(shifts.publishedAt),
          inArray(shifts.status, ["offered", "confirmed"]),
          // A shift marked a no-show or excused is already left out of pay.
          isNull(shifts.attendance),
          await inDepartment(shifts.departmentId),
        ),
      ),
  ]);

  // A shift counts as worked when any clock-in is tied to it, whenever it was made.
  const shiftIds = ended.map((s) => s.id);
  const clocked = new Set(
    shiftIds.length
      ? (await db.select({ shiftId: timePunches.shiftId }).from(timePunches).where(inArray(timePunches.shiftId, shiftIds))).map((r) => r.shiftId)
      : [],
  );

  const what = (p: { title: string | null; positionName: string | null }) => [p.title, p.positionName].filter(Boolean).join(" · ") || "No game";

  const stillIn = open
    .filter((p) => dayKey(p.clockIn) < day)
    .map((p) => ({ personId: p.personId, name: nameOf(p), day: dayKey(p.clockIn), detail: `${what(p)}, clocked in, never clocked out` }));

  const unapproved = punches
    .filter((p) => p.clockOut && !p.approvedAt)
    .map((p) => ({ personId: p.personId, name: nameOf(p), day: dayKey(p.clockIn), detail: `${what(p)}, ${+workedHours(p, now).toFixed(2)} hrs` }));

  const noClock = ended
    .filter((s) => !clocked.has(s.id) && clocksIn(staff.find((x) => x.id === s.personId)?.type))
    .map((s) => ({ personId: s.personId!, name: nameOf(s), day: dayKey(s.startsAt), detail: `${what(s)}, no clock-in` }));

  // Hours worked each week (the department's weeks) against the weekly limit.
  const byWeek = new Map<string, { personId: number; week: string; hours: number }>();
  for (const p of punches) {
    if (!p.clockOut) continue;
    const week = weekStart(dayKey(p.clockIn));
    const key = `${p.personId}|${week}`;
    const row = byWeek.get(key) ?? { personId: p.personId, week, hours: 0 };
    row.hours += workedHours(p, now);
    byWeek.set(key, row);
  }
  const person = new Map(staff.map((p) => [p.id, p]));
  const overItems: PayrollIssue[] = [];
  for (const w of byWeek.values()) {
    const p = person.get(w.personId);
    const limit = p ? personLimit(p, limits, w.week) : null;
    if (p && limit != null && w.hours > limit + 1e-9)
      overItems.push({ personId: p.id, name: nameOf(p), day: w.week, detail: `Week of this day: ${+w.hours.toFixed(2)} hrs worked, limit ${limit}` });
  }

  const { lateReportFrom: lo, lateReportTo: hi } = rules();
  const late = punches
    .filter((p) => p.shiftStart && p.clockIn > p.shiftStart)
    .map((p) => ({ p, minutes: Math.round(hoursBetween(p.shiftStart!, p.clockIn) * 60) }))
    .filter(({ minutes }) => minutes >= lo && (hi === null || minutes <= hi))
    .map(({ p, minutes }) => ({ personId: p.personId, name: nameOf(p), day: dayKey(p.clockIn), detail: `${what(p)}, ${minutes} min late` }));

  // Overlapping clock time (security review, 2026-11-18): new saves can't overlap, but older ones may.
  const all = [...new Map([...punches, ...open].map((p) => [p.id, p])).values()].sort(
    (a, b) => a.personId - b.personId || a.clockIn.localeCompare(b.clockIn),
  );
  const overlaps: PayrollIssue[] = [];
  for (let i = 1; i < all.length; i++) {
    const [a, b] = [all[i - 1], all[i]];
    if (a.personId === b.personId && (a.clockOut ?? now) > b.clockIn)
      overlaps.push({
        personId: b.personId,
        name: nameOf(b),
        day: dayKey(b.clockIn),
        detail: `${formatTime(b.clockIn)} clock-in overlaps the one from ${formatTime(a.clockIn)} to ${a.clockOut ? formatTime(a.clockOut) : "now"}`,
      });
  }

  // A time in the repeated hour with no recorded offset was typed by hand (or is from before 0063), so it reads as the first pass.
  const repeatedHour = (t: string | null, offset: number | null) => !!t && offset == null && isRepeatedTime(t);
  const repeated = punches
    .filter((p) => repeatedHour(p.clockIn, p.clockInOffset) || repeatedHour(p.clockOut, p.clockOutOffset))
    .map((p) => ({
      personId: p.personId,
      name: nameOf(p),
      day: dayKey(p.clockIn),
      detail: `${what(p)}, ${formatTime(p.clockIn)} – ${p.clockOut ? formatTime(p.clockOut) : "now"}`,
    }));

  // Whole weeks (security review, 2026-11-18): a week that started in the period before counts its earlier days too.
  const weekPunches = weekStart(from) < from ? await punchesBetween(weekStart(from), end) : punches;
  const overtime = hoursOver40(
    weekPunches.filter((p) => p.clockOut),
    now,
  ).map((w) => {
    const p = person.get(w.personId);
    return {
      personId: w.personId,
      name: p ? nameOf(p) : "Someone",
      day: w.week,
      detail: `Week of this day: ${+w.hours.toFixed(2)} hrs worked, ${+w.over.toFixed(2)} over ${overtimeAfter()}`,
    };
  });

  const byDay = (a: PayrollIssue, b: PayrollIssue) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name);
  const last = addDays(end, -1);
  const manage = `/time-clock/manage?from=${from}&to=${last}&status=unapproved`;
  const checks: PayrollCheck[] = [
    {
      id: "open",
      title: "Still Clocked In",
      fix: "Clock them out with the right time, or their hours won't be counted.",
      href: "/time-clock",
      linkLabel: "Open Time Clock",
      items: stillIn.sort(byDay),
    },
    {
      id: "unapproved",
      title: "Time Sheets Not Approved",
      fix: "Only approved time sheets are paid. Check the hours and approve them.",
      href: manage,
      linkLabel: "Approve Time Sheets",
      items: unapproved.sort(byDay),
      matching: punches.filter((p) => p.clockOut && !p.approvedAt && matchesShift(p)).map((p) => p.id),
    },
    {
      id: "noclock",
      title: "Shifts With No Clock-In",
      fix: "Add the clock time if they worked. If they didn't, mark them a no-show or excused on Time Clock, because games pay from the schedule.",
      href: "/time-clock/add",
      linkLabel: "Add Clock Time",
      items: noClock.sort(byDay),
    },
    {
      id: "over",
      title: "Over the Weekly Hour Limit",
      fix: "Check these hours are right before they're sent.",
      href: manage.replace("status=unapproved", "status=all"),
      linkLabel: "Review Time Sheets",
      items: overItems.sort(byDay),
    },
    {
      id: "late",
      title: "Clocked In Late",
      fix: `${lo}${hi === null ? " or more" : ` to ${hi}`} minutes after call time. Make sure the hours match when they started.`,
      href: `/reports?report=lateclock&from=${from}&to=${last}`,
      linkLabel: "Late Clock-Ins Report",
      items: late.sort(byDay),
    },
    {
      id: "overlap",
      title: "Overlapping Time",
      fix: "The same hours are counted twice. Fix or delete one of the clock-ins.",
      href: manage.replace("status=unapproved", "status=all"),
      linkLabel: "Review Time Sheets",
      items: overlaps.sort(byDay),
    },
    {
      id: "dst",
      title: "Time in the Repeated Daylight-Saving Hour",
      fix: "Time falls in the repeated daylight-saving hour; check it. Clocks fell back, so 1:00 to 2:00 AM happened twice, and a time typed by hand counts as the first time through.",
      href: manage.replace("status=unapproved", "status=all"),
      linkLabel: "Review Time Sheets",
      items: repeated.sort(byDay),
    },
    {
      id: "overtime",
      title: `Over ${overtimeAfter()} Hours in a Week`,
      fix: `Hours over ${overtimeAfter()} are in the download's "Hours over ${overtimeAfter()}" column. CallTime doesn't change the pay: check with HR how they're paid.`,
      href: manage.replace("status=unapproved", "status=all"),
      linkLabel: "Review Time Sheets",
      items: overtime.sort(byDay),
    },
  ];
  return checks;
}
