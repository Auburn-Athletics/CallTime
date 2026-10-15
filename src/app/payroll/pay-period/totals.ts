import "server-only";
import { workedHours } from "@/lib/clock";
import { listPeople, payRateLookup, punchesBetween, scheduledHours } from "@/lib/data";
import { payBasis, payFor, paysNothing } from "@/lib/pay";
import type { PersonType } from "@/db/schema";
import { DOLLARS_PER_UNIT } from "../kronos/lines";
import { features } from "@/lib/features";

/**
 * What the third pay group is called: confirmed time sheets, or, when employees
 * don't clock in (Admin settings › Scheduling), every other published shift at its flat rate.
 */
export const otherLabel = () => (features().clockIn ? { one: "Time sheet", many: "Time sheets" } : { one: "Shift", many: "Other shifts" });

export { DEFAULT_PERIOD_START, PERIOD_DAYS, periodStartFor, pickPeriod } from "@/lib/pay-period";

export type PeriodLine = {
  personId: number;
  lastName: string;
  firstName: string;
  type: PersonType | null;
  bannerId: string | null;
  employeeId: string | null;
  day: string;
  source: "linear" | "football" | "timesheet";
  title: string | null;
  showTypeName: string | null;
  positionName: string | null;
  hours: number;
  payCents: number | null;
};

export type PeriodPerson = {
  personId: number;
  lastName: string;
  firstName: string;
  type: PersonType | null;
  bannerId: string | null;
  employeeId: string | null;
  linear: { games: number; pay: number };
  football: { games: number; pay: number };
  timesheets: { hours: number; pay: number };
  totalCents: number;
  units: number;
  unpriced: number;
};

/**
 * Payroll › Pay Period (Jake, 2026-10-15): for each employee, their linear
 * and football games (published shifts, at the per-game rate) plus their confirmed
 * time sheets for everything else (hours × rate), added up and ÷ 25 for units.
 * A linear or football game's time sheet isn't counted again. Full-time staff
 * are paid $0, so they're left off.
 */
export async function periodTotals(from: string, end: string) {
  const clockIn = features().clockIn;
  const [scheduled, punches, rateOf, staff] = await Promise.all([
    scheduledHours(from, end),
    clockIn ? punchesBetween(from, end, { finishedOnly: true, approved: true }) : [],
    payRateLookup(),
    listPeople({ includeInactive: true }),
  ]);
  const byId = new Map(staff.map((p) => [p.id, p]));
  const lines: PeriodLine[] = [];
  const who = (personId: number, firstName: string, lastName: string) => {
    const p = byId.get(personId);
    return { personId, firstName, lastName, type: p?.type ?? null, bannerId: p?.bannerId ?? null, employeeId: p?.employeeId ?? null };
  };
  for (const s of scheduled) {
    const basis = payBasis(s.showTypeName);
    const flat = basis === "linear" || basis === "football";
    // With no clocking in, every published shift pays its flat rate.
    if ((!flat && clockIn) || !s.published || paysNothing(s.type)) continue;
    const rate = rateOf(s.personId, s.positionId, s.showTypeName);
    lines.push({
      ...who(s.personId, s.firstName, s.lastName),
      day: s.startsAt.slice(0, 10),
      source: flat ? basis : "timesheet",
      title: s.title,
      showTypeName: s.showTypeName,
      positionName: s.positionName,
      hours: s.hours,
      payCents: rate ? payFor(rate, s.hours) : null,
    });
  }
  for (const p of [...punches].reverse()) {
    const basis = payBasis(p.showTypeName);
    if (basis === "linear" || basis === "football" || paysNothing(byId.get(p.personId)?.type)) continue;
    const rate = rateOf(p.personId, p.positionId, p.showTypeName);
    const hours = workedHours(p, p.clockOut!);
    lines.push({
      ...who(p.personId, p.firstName, p.lastName),
      day: p.clockIn.slice(0, 10),
      source: "timesheet",
      title: p.title,
      showTypeName: p.showTypeName,
      positionName: p.positionName,
      hours,
      payCents: rate ? payFor(rate, hours) : null,
    });
  }
  lines.sort((a, b) => a.day.localeCompare(b.day));

  const people = new Map<number, PeriodPerson>();
  for (const l of lines) {
    const t = people.get(l.personId) ?? {
      personId: l.personId,
      lastName: l.lastName,
      firstName: l.firstName,
      type: l.type,
      bannerId: l.bannerId,
      employeeId: l.employeeId,
      linear: { games: 0, pay: 0 },
      football: { games: 0, pay: 0 },
      timesheets: { hours: 0, pay: 0 },
      totalCents: 0,
      units: 0,
      unpriced: 0,
    };
    const pay = l.payCents ?? 0;
    if (l.payCents == null) t.unpriced += 1;
    if (l.source === "timesheet") {
      t.timesheets.hours += l.hours;
      t.timesheets.pay += pay;
    } else {
      t[l.source].games += 1;
      t[l.source].pay += pay;
    }
    t.totalCents += pay;
    people.set(l.personId, t);
  }
  for (const t of people.values()) t.units = Math.round((t.totalCents / 100 / DOLLARS_PER_UNIT) * 100) / 100;
  const rows = [...people.values()].sort((a, b) => `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`));
  const sum = (f: (r: PeriodPerson) => number) => rows.reduce((n, r) => n + f(r), 0);
  return {
    lines,
    rows,
    totals: {
      linear: sum((r) => r.linear.pay),
      football: sum((r) => r.football.pay),
      timesheets: sum((r) => r.timesheets.pay),
      total: sum((r) => r.totalCents),
      units: Math.round(sum((r) => r.units) * 100) / 100,
      unpriced: sum((r) => r.unpriced),
    },
  };
}
