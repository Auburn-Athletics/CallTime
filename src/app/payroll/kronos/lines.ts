import "server-only";
import { listPeople, payRateLookup, punchesBetween, scheduledHours } from "@/lib/data";
import { hourlyType, payFor, paysNothing, rateName, type RateKind } from "@/lib/pay";
import { workedHours } from "@/lib/clock";
import { features } from "@/lib/features";
import type { PersonType } from "@/db/schema";

/**
 * Dollars in one Kronos unit. Every shift goes to Kronos as units: what it
 * pays ÷ 25 (Jake, 2026-10-13: linear rate ÷ 25, then the same for everything).
 */
export const DOLLARS_PER_UNIT = 25;

/** The pay code for a rate type: "Linear", "Football", "Digital hourly", "VB hourly", "WEP-AV hourly", or the department's own. */
export const payCode = (kind: RateKind) => `${rateName(kind)}${hourlyType(kind) ? " hourly" : ""}`;

export type KronosLine = {
  punchId: number;
  personId: number;
  firstName: string;
  lastName: string;
  type: PersonType | null;
  employeeTypeId: number | null;
  bannerId: string | null;
  employeeId: string | null;
  day: string;
  title: string | null;
  showTypeName: string | null;
  positionName: string | null;
  payCode: string;
  /** What the shift pays ÷ 25; null when no rate is set. */
  units: number | null;
  /** Hours on the clock, for reference. */
  hours: number;
  rateCents: number | null;
  payCents: number | null;
};

/**
 * Approved time sheets in [from, end) as lines for Kronos, each in units: its
 * pay ÷ 25 (a game's flat rate, or hours × the hourly rate). Full-time staff
 * are paid $0, so they're left off.
 */
export async function kronosLines(from: string, end: string): Promise<KronosLine[]> {
  if (!features().clockIn) return shiftLines(from, end);
  const [punches, rateOf, staff] = await Promise.all([
    punchesBetween(from, end, { finishedOnly: true, approved: true }),
    payRateLookup(),
    listPeople({ includeInactive: true }),
  ]);
  const byId = new Map(staff.map((p) => [p.id, p]));
  const lines: KronosLine[] = [];
  for (const p of [...punches].reverse()) {
    const person = byId.get(p.personId);
    if (paysNothing(person?.type)) continue;
    const rate = rateOf(p.personId, p.positionId, p.showTypeName);
    const worked = workedHours(p, p.clockOut!);
    const pay = rate ? payFor(rate, worked) : null;
    lines.push({
      punchId: p.id,
      personId: p.personId,
      firstName: p.firstName,
      lastName: p.lastName,
      type: person?.type ?? null,
      employeeTypeId: person?.employeeTypeId ?? null,
      bannerId: person?.bannerId ?? null,
      employeeId: person?.employeeId ?? null,
      day: p.clockIn.slice(0, 10),
      title: p.title,
      showTypeName: p.showTypeName,
      positionName: p.positionName,
      payCode: rate ? (rate.plain ? (p.positionName ?? "Hourly") : payCode(rate.basis)) : "No rate set",
      units: pay == null ? null : Math.round((pay / 100 / DOLLARS_PER_UNIT) * 100) / 100,
      hours: Math.round(worked * 100) / 100,
      rateCents: rate?.cents ?? null,
      payCents: pay,
    });
  }
  return lines;
}

/** With no clocking in (Admin settings › Scheduling): every published shift, each at its flat rate. */
async function shiftLines(from: string, end: string): Promise<KronosLine[]> {
  const [scheduled, rateOf, staff] = await Promise.all([scheduledHours(from, end), payRateLookup(), listPeople({ includeInactive: true })]);
  const byId = new Map(staff.map((p) => [p.id, p]));
  return scheduled
    .filter((s) => s.published && !paysNothing(s.type))
    .map((s) => {
      const person = byId.get(s.personId);
      const rate = rateOf(s.personId, s.positionId, s.showTypeName);
      const pay = rate ? payFor(rate, s.hours) : null;
      return {
        punchId: s.shiftId,
        personId: s.personId,
        firstName: s.firstName,
        lastName: s.lastName,
        type: person?.type ?? null,
        employeeTypeId: person?.employeeTypeId ?? null,
        bannerId: person?.bannerId ?? null,
        employeeId: person?.employeeId ?? null,
        day: s.startsAt.slice(0, 10),
        title: s.title,
        showTypeName: s.showTypeName,
        positionName: s.positionName,
        payCode: rate ? (rate.plain ? s.positionName : payCode(rate.basis).replace(" hourly", "")) : "No rate set",
        units: pay == null ? null : Math.round((pay / 100 / DOLLARS_PER_UNIT) * 100) / 100,
        hours: Math.round(s.hours * 100) / 100,
        rateCents: rate?.cents ?? null,
        payCents: pay,
      };
    });
}
