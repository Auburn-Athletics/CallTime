import "server-only";
import { workedHours } from "@/lib/clock";
import { listPeople, listShowTypes, payRateLookup, punchesBetween, scheduledHours } from "@/lib/data";
import { addDays, weekStart } from "@/lib/time";
import { kronosIdKind } from "@/lib/employee-types";
import { hourlyType, payBasis, payFor, paysNothing, rateName, type Rate, type RateKind } from "@/lib/pay";
import type { PersonType } from "@/db/schema";
import { toUnits } from "@/lib/rules";
import { features } from "@/lib/features";

/**
 * What the third pay group is called: confirmed time sheets, or, when employees
 * don't clock in (Admin settings › Scheduling), every other published shift at its flat rate.
 */
export const otherLabel = () => (features().clockIn ? { one: "Time sheet", many: "Time sheets" } : { one: "Shift", many: "Other shifts" });

import { adjustUnits, hoursOver40 } from "@/lib/pay-period";

/** The pay code for a rate type: "Linear", "Football", "Digital hourly", "VB hourly", "WEP-AV hourly", or the department's own. */
export const payCode = (kind: RateKind) => `${rateName(kind)}${hourlyType(kind) ? " hourly" : ""}`;
/** A line's pay code (Jake, 2026-10-21: kept from the old Kronos tab); an hourly-only position's rate is coded by the position. */
const codeFor = (rate: Rate | null, positionName: string | null) =>
  rate ? (rate.plain ? (positionName ?? "Hourly") : payCode(rate.basis)) : "No rate set";

/** Kronos's ID for a person: Banner ID for students, otherwise Employee ID (either one when the other is missing). */
export const kronosId = (p: { type: PersonType | null; employeeTypeId?: number | null; bannerId: string | null; employeeId: string | null }) =>
  // Which ID an employee type sends is set on Staff › Employee Types (Jake, 2026-11-01).
  (kronosIdKind(p.type, p.employeeTypeId) === "banner" ? p.bannerId : p.employeeId) ?? p.employeeId ?? p.bannerId;

/**
 * Whether a missing Kronos ID should be flagged: students only. TES, PSC and full-time staff
 * don't have an ID, so theirs is never counted as missing (Jake, 2026-11-18).
 */
export const needsKronosId = (p: { type: PersonType | null }) => p.type === "student";

/** A student with no ID to send to Kronos. */
export const missingKronosId = (p: Parameters<typeof kronosId>[0]) => needsKronosId(p) && !kronosId(p);

export { DEFAULT_PERIOD_START, periodAfter, periodBefore, periodStartFor, pickPeriod } from "@/lib/pay-period";

export type PeriodLine = {
  personId: number;
  lastName: string;
  firstName: string;
  type: PersonType | null;
  employeeTypeId: number | null;
  bannerId: string | null;
  employeeId: string | null;
  day: string;
  /** "own": a show type with its own units columns, like WEP-AV. */
  source: "linear" | "football" | "timesheet" | "own";
  title: string | null;
  showTypeName: string | null;
  positionName: string | null;
  payCode: string;
  hours: number;
  payCents: number | null;
};

export type PeriodPerson = {
  personId: number;
  lastName: string;
  firstName: string;
  type: PersonType | null;
  employeeTypeId: number | null;
  bannerId: string | null;
  employeeId: string | null;
  linear: { games: number; pay: number };
  football: { games: number; pay: number };
  timesheets: { hours: number; pay: number };
  totalCents: number;
  units: number;
  /** Units rounded up to the next quarter. */
  adjustedUnits: number;
  /** Pay from each show type with its own units, by show type name, kept out of the total and units. */
  own: Record<string, OwnUnits>;
  /** Units by pay code, own-units show types included. */
  codes: Record<string, number>;
  unpriced: number;
  /** Approved clock time over 40 hours in a week, added up over the weeks in the period. For payroll to see only: pay isn't changed. */
  hoursOver40: number;
};

/** "Linear 2.40 · Digital hourly 1.20" */
export const codesText = (codes: Record<string, number>, sep = " · ") =>
  Object.entries(codes)
    .map(([code, units]) => `${code} ${units.toFixed(2)}`)
    .join(sep);

export type OwnUnits = { hours: number; pay: number; units: number; adjustedUnits: number };

/**
 * Payroll › Pay Period (Jake, 2026-10-15): for each employee, their linear
 * and football games (published shifts, at the per-game rate) plus their confirmed
 * time sheets for everything else (hours × rate), added up and ÷ the unit's dollars for units.
 * A linear or football game's time sheet isn't counted again. Full-time staff
 * are paid $0, so they're left off. Show types with their own units (Staff ›
 * Show Types, Jake 2026-10-19: Auburn's WEP-AV) are added up separately, each
 * with its own units and adjusted units.
 */
export async function periodTotals(from: string, end: string, only?: { personId?: number }) {
  const clockIn = features().clockIn;
  const [scheduled, punches, rateOf, staff, types] = await Promise.all([
    scheduledHours(from, end, only?.personId),
    clockIn ? punchesBetween(from, end, { finishedOnly: true, approved: true, personId: only?.personId }) : [],
    payRateLookup(),
    listPeople({ includeInactive: true }),
    listShowTypes(),
  ]);
  const ownTypes = types.filter((t) => t.ownUnits).map((t) => t.name);
  const isOwn = (name: string | null) => !!name && ownTypes.includes(name);
  const byId = new Map(staff.map((p) => [p.id, p]));
  const lines: PeriodLine[] = [];
  const who = (personId: number, firstName: string, lastName: string) => {
    const p = byId.get(personId);
    return {
      personId,
      firstName,
      lastName,
      type: p?.type ?? null,
      employeeTypeId: p?.employeeTypeId ?? null,
      bannerId: p?.bannerId ?? null,
      employeeId: p?.employeeId ?? null,
    };
  };
  for (const s of scheduled) {
    // Rates paid per game come from the schedule (Payroll › Show Type Rates); Linear and Football get their own columns.
    const basis = payBasis(s.showTypeName);
    const flat = !hourlyType(basis);
    const column = basis === "linear" || basis === "football" ? basis : null;
    // With no clocking in, every published shift pays its flat rate.
    if ((!flat && clockIn) || !s.published || paysNothing(byId.get(s.personId) ?? s.type)) continue;
    const rate = rateOf(s.personId, s.positionId, s.showTypeName, s.eventId);
    lines.push({
      ...who(s.personId, s.firstName, s.lastName),
      day: s.startsAt.slice(0, 10),
      source: isOwn(s.showTypeName) ? "own" : flat && column ? column : "timesheet",
      title: s.title,
      showTypeName: s.showTypeName,
      positionName: s.positionName,
      payCode: codeFor(rate, s.positionName),
      hours: s.hours,
      payCents: rate ? payFor(rate, s.hours) : null,
    });
  }
  for (const p of [...punches].reverse()) {
    const basis = payBasis(p.showTypeName);
    if (!hourlyType(basis) || paysNothing(byId.get(p.personId))) continue;
    const own = isOwn(p.showTypeName);
    const rate = rateOf(p.personId, p.positionId, p.showTypeName, p.eventId);
    const hours = workedHours(p, p.clockOut!);
    lines.push({
      ...who(p.personId, p.firstName, p.lastName),
      day: p.clockIn.slice(0, 10),
      source: own ? "own" : "timesheet",
      title: p.title,
      showTypeName: p.showTypeName,
      positionName: p.positionName,
      payCode: codeFor(rate, p.positionName),
      hours,
      payCents: rate ? payFor(rate, hours) : null,
    });
  }
  lines.sort((a, b) => a.day.localeCompare(b.day));

  const people = new Map<number, PeriodPerson>();
  const codePay = new Map<number, Record<string, number>>();
  for (const l of lines) {
    const t = people.get(l.personId) ?? {
      personId: l.personId,
      lastName: l.lastName,
      firstName: l.firstName,
      type: l.type,
      employeeTypeId: l.employeeTypeId,
      bannerId: l.bannerId,
      employeeId: l.employeeId,
      linear: { games: 0, pay: 0 },
      football: { games: 0, pay: 0 },
      timesheets: { hours: 0, pay: 0 },
      totalCents: 0,
      units: 0,
      adjustedUnits: 0,
      own: Object.fromEntries(ownTypes.map((n) => [n, { hours: 0, pay: 0, units: 0, adjustedUnits: 0 }])),
      codes: {},
      unpriced: 0,
      hoursOver40: 0,
    };
    const pay = l.payCents ?? 0;
    codePay.set(l.personId, { ...codePay.get(l.personId), [l.payCode]: (codePay.get(l.personId)?.[l.payCode] ?? 0) + pay });
    if (l.payCents == null) t.unpriced += 1;
    if (l.source === "own") {
      const o = t.own[l.showTypeName!];
      o.hours += l.hours;
      o.pay += pay;
      people.set(l.personId, t);
      continue;
    } else if (l.source === "timesheet") {
      t.timesheets.hours += l.hours;
      t.timesheets.pay += pay;
    } else {
      t[l.source].games += 1;
      t[l.source].pay += pay;
    }
    t.totalCents += pay;
    people.set(l.personId, t);
  }
  for (const t of people.values()) {
    t.units = toUnits(t.totalCents);
    t.adjustedUnits = adjustUnits(t.units);
    t.codes = Object.fromEntries(Object.entries(codePay.get(t.personId) ?? {}).map(([code, pay]) => [code, toUnits(pay)]));
    for (const o of Object.values(t.own)) {
      o.units = toUnits(o.pay);
      o.adjustedUnits = adjustUnits(o.units);
    }
  }
  // Hours over 40 a week (security review, 2026-11-18), from approved clock time, whatever it paid. A week belongs to
  // the pay period it ends in and counts all of its days, even ones in the period before, so a week split across two
  // periods is counted once, whole. Informational: whether overtime is paid, and how, is HR's policy, so pay amounts
  // above aren't changed.
  const weekPunches = clockIn ? await punchesBetween(weekStart(from), end, { finishedOnly: true, approved: true, personId: only?.personId }) : [];
  for (const w of hoursOver40(weekPunches, "")) {
    if (addDays(w.week, 6) >= end) continue; // ends in the next period: counted there
    const t = people.get(w.personId);
    if (t) t.hoursOver40 += w.over;
  }
  const rows = [...people.values()].sort((a, b) => `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`));
  const sum = (f: (r: PeriodPerson) => number) => rows.reduce((n, r) => n + f(r), 0);
  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    lines,
    rows,
    ownTypes,
    totals: {
      linear: sum((r) => r.linear.pay),
      football: sum((r) => r.football.pay),
      timesheets: sum((r) => r.timesheets.pay),
      total: sum((r) => r.totalCents),
      units: round2(sum((r) => r.units)),
      adjustedUnits: round2(sum((r) => r.adjustedUnits)),
      own: Object.fromEntries(
        ownTypes.map((n) => [
          n,
          {
            hours: round2(sum((r) => r.own[n].hours)),
            pay: sum((r) => r.own[n].pay),
            units: round2(sum((r) => r.own[n].units)),
            adjustedUnits: round2(sum((r) => r.own[n].adjustedUnits)),
          },
        ]),
      ) as Record<string, OwnUnits>,
      unpriced: sum((r) => r.unpriced),
    },
  };
}
