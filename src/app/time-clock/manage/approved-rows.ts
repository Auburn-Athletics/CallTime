import { breakSecondsOf, workedHours } from "@/lib/clock";
import { payRateLookup, punchesBetween } from "@/lib/data";
import { payFor, rateKindLabel } from "@/lib/pay";
import { addDays, today } from "@/lib/time";

const isDay = (v: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * Approved clock-ins for the CSV and Excel downloads (one row per clock-in), for
 * ?from=&to= (default the last 7 days), optionally one ?person= or ?show= type.
 */
export async function approvedRows(q: URLSearchParams) {
  const from = isDay(q.get("from")) ? q.get("from")! : addDays(today(), -6);
  const to = isDay(q.get("to")) ? q.get("to")! : today();
  const showId = Number(q.get("show")) || undefined;
  const [rateOf, all] = await Promise.all([
    payRateLookup(),
    punchesBetween(from, addDays(to, 1), { personId: Number(q.get("person")) || undefined, finishedOnly: true, approved: true }),
  ]);
  const rows = (showId ? all.filter((p) => p.showTypeId === showId) : all).reverse().map((p) => {
    const rate = rateOf(p.personId, p.positionId, p.showTypeName, p.eventId);
    const hours = workedHours(p, p.clockOut!);
    return {
      personId: p.personId,
      lastName: p.lastName,
      firstName: p.firstName,
      clockIn: p.clockIn.slice(0, 16),
      clockOut: p.clockOut!.slice(0, 16),
      breakMinutes: Math.round(breakSecondsOf(p, p.clockOut!) / 60),
      hours,
      rate: rate == null ? null : rate.cents / 100,
      rateType: rate ? rateKindLabel(rate.basis) : "",
      pay: rate == null ? null : payFor(rate, hours) / 100,
      showType: p.showTypeName ?? "",
      position: p.positionName ?? "",
      game: p.title ?? "",
      notes: p.notes ?? "",
      approved: p.approvedAt?.slice(0, 16) ?? "",
    };
  });
  return { from, to, rows };
}
