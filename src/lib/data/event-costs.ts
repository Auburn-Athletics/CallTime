import "server-only";
import { payFor } from "@/lib/pay";
import { hoursBetween } from "@/lib/time";
import { payRateLookup } from "./punches";
import type { EventWithShifts } from "./catalog";

export type EventCost = {
  /** Different people on the crew (offered or confirmed shifts). */
  people: number;
  /** Scheduled hours on the crew. */
  hours: number;
  /** Scheduled hours divided by people, null with nobody on it. */
  avgHours: number | null;
  /** What the crew is paid for the event at their pay rates; full-time staff are $0. */
  costCents: number;
  /** Shifts with someone on them but no pay rate set, left out of the cost. */
  unpriced: number;
};

/**
 * Event Coverage's people, average hours and cost (Dec 2 list, Jake): one entry per event, from the shifts people are on
 * (offered or confirmed), priced the way Payroll › Pay Period prices them: Pay for This Game, then the person's own
 * rate, then the position's, by the show type's rate type.
 */
export async function eventCosts(events: EventWithShifts[], showTypeName: (id: number | null) => string | null): Promise<Map<number, EventCost>> {
  const rateOf = await payRateLookup();
  const out = new Map<number, EventCost>();
  for (const e of events) {
    const crew = e.shifts.filter((s) => s.personId != null && (s.status === "offered" || s.status === "confirmed"));
    const people = new Set(crew.map((s) => s.personId));
    let hours = 0;
    let costCents = 0;
    let unpriced = 0;
    for (const s of crew) {
      const h = hoursBetween(s.startsAt, s.endsAt);
      hours += h;
      const rate = rateOf(s.personId, s.positionId, showTypeName(e.showTypeId), e.id);
      if (rate) costCents += payFor(rate, h);
      else unpriced++;
    }
    out.set(e.id, { people: people.size, hours, avgHours: people.size ? hours / people.size : null, costCents, unpriced });
  }
  return out;
}
