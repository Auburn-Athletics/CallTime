import { money } from "@/lib/money";
import { features } from "@/lib/features";
import { isDemo } from "@/lib/demo-mode";

/**
 * How a show type pays, by its name: "linear" pays the position's Linear rate
 * per game, "football" its Football rate per game, "videoboard" (or "VB") its
 * VB rate per hour, "WEP-AV" its WEP-AV rate per hour, and everything else
 * its Digital rate per hour.
 */
export const RATE_KINDS = ["hourly", "vb", "linear", "football", "wepav"] as const;
export type RateKind = (typeof RATE_KINDS)[number];

/**
 * The show type with its own rate (Jake, 2026-10-19): WEP-AV at Auburn, Special events on the demo site.
 * The root layout tells the browser which site it's on (globalThis.__DEMO), since DEMO_MODE is server-only.
 */
export const ownRateName = () => (((globalThis as { __DEMO?: boolean }).__DEMO ?? isDemo()) ? "Special events" : "WEP-AV");
const ownRateMatch = (name: string) => (ownRateName() === "WEP-AV" ? /wep\W*av/i : /special\s*events?/i).test(name);

/**
 * Box headings for the rates. "hourly" is the Digital rate (the default for any other show type).
 * When employees don't clock in (Admin settings › Scheduling, Jake 2026-10-15) Digital and VB are flat rates per game too.
 */
export const rateKindLabel = (kind: RateKind) =>
  ({ hourly: "Digital", vb: "VB", linear: "Linear", football: "Football", wepav: ownRateName() })[kind] +
  (kind === "hourly" || kind === "vb" || kind === "wepav" ? (features().clockIn ? " per hour" : " per game") : "");

/** Form field names for the four rates (the Digital box predates the others and is "rate"). */
export const RATE_FIELD: Record<RateKind, string> = { hourly: "rate", vb: "vb", linear: "linear", football: "football", wepav: "wepav" };

/** Rates paid by the hour; the rest are paid once per game. With no clocking in, every rate is paid once per shift. */
export const perHour = (kind: RateKind) => features().clockIn && (kind === "hourly" || kind === "vb" || kind === "wepav");

/** "Hourly", or "Flat" when employees don't clock in: the heading for an hourly-only position's rates. */
export const plainKind = () => (features().clockIn ? "Hourly" : "Flat");

/** "/hr" for an hourly rate, "/shift" when employees don't clock in and it's a flat rate. */
export const plainUnit = () => (features().clockIn ? "/hr" : "/shift");

export const payBasis = (showTypeName: string | null | undefined): RateKind => {
  const name = showTypeName ?? "";
  if (ownRateMatch(name)) return "wepav";
  if (/linear/i.test(name)) return "linear";
  if (/football/i.test(name)) return "football";
  if (/videoboard|\bvb\b/i.test(name)) return "vb";
  return "hourly";
};

/** A position's (or a person's) rates in cents. */
export type RateSet = Record<RateKind, number | null | undefined>;

/** A rate in cents and which kind it is. "plain" marks an hourly-only position's rate (labelled just "/hr"). */
export type Rate = { basis: RateKind; cents: number; plain?: boolean };

/** What a shift pays: hours times an hourly rate, or the per-game amount. */
export const payFor = (rate: Rate, hours: number) => (perHour(rate.basis) ? Math.round(hours * rate.cents) : rate.cents);

const short = (kind: RateKind) => ({ hourly: " digital", vb: " VB", linear: " linear", football: " football", wepav: ` ${ownRateName()}` })[kind];

/** "$15.50/hr digital", "$14.00/hr VB", "$75.00 linear", "$90.00 football" or "$16.00/hr WEP-AV" (no "/hr" when employees don't clock in). */
export const rateLabel = (rate: Rate) =>
  `${money(rate.cents)}${rate.plain ? plainUnit() : `${perHour(rate.basis) ? "/hr" : ""}${short(rate.basis)}`}`;

/** Every rate that's set, joined with dots, or "No rate set". */
export const ratesLabel = (rates: RateSet) =>
  RATE_KINDS.flatMap((k) => (rates[k] == null ? [] : [rateLabel({ basis: k, cents: rates[k]! })])).join(" · ") || "No rate set";

/** The rate a show type pays out of a set. Null when that one isn't set. */
export const pickRate = (showTypeName: string | null | undefined, rates: RateSet): Rate | null => {
  const basis = payBasis(showTypeName);
  const cents = rates[basis];
  return cents == null ? null : { basis, cents };
};

/**
 * Hourly-only positions (Office Hours, Training) pay one hourly rate whatever
 * the show type: the student rate, or the TES rate for TES staff.
 */
export type HourlyOnly = { hourlyOnly?: boolean | null; hourlyRateCents?: number | null; tesRateCents?: number | null };

/** "$9.00/hr students · $11.00/hr TES" for an hourly-only position. */
export const hourlyOnlyLabel = (p: HourlyOnly) =>
  [
    p.hourlyRateCents != null && `${money(p.hourlyRateCents)}${plainUnit()} students`,
    p.tesRateCents != null && `${money(p.tesRateCents)}${plainUnit()} TES`,
  ]
    .filter(Boolean)
    .join(" · ") || "No rate set";

/** A position's rates as one line: the hourly-only pair, or the four kinds. */
export const positionRatesLabel = (p: HourlyOnly & RateRow) => (p.hourlyOnly ? hourlyOnlyLabel(p) : ratesLabel(ratesOf(p)));

/** The hourly rate a new person in an hourly-only position starts at. */
export const startingHourly = (p: HourlyOnly, personType: string | null | undefined) =>
  personType === "tes" ? (p.tesRateCents ?? p.hourlyRateCents ?? null) : (p.hourlyRateCents ?? null);

/** Full-time staff aren't paid any of these rates for their shifts (Jake, 2026-10-13), so theirs show as $0. */
export const paysNothing = (personType: string | null | undefined) => personType === "full_time";

/**
 * The rate a person is paid on a shift: $0 for full-time staff; a PSC's own
 * rate per hour when they have one (Jake, 2026-10-15); for an hourly-only
 * position their hourly rate (else the student or TES rate); otherwise the
 * rate the show type picks from their own rates or the position's.
 */
export const personRate = (
  personType: string | null | undefined,
  showTypeName: string | null | undefined,
  own: RateRow | null | undefined,
  position: (HourlyOnly & RateRow) | null | undefined,
  pscRateCents?: number | null,
): Rate | null => {
  if (personType === "psc" && pscRateCents != null) return { basis: "hourly", cents: pscRateCents, plain: true };
  if (position?.hourlyOnly) {
    if (paysNothing(personType)) return { basis: "hourly", cents: 0, plain: true };
    const cents = own?.hourlyRateCents ?? startingHourly(position, personType);
    return cents == null ? null : { basis: "hourly", cents, plain: true };
  }
  return paysNothing(personType) ? { basis: payBasis(showTypeName), cents: 0 } : pickRate(showTypeName, ratesOf(own, position));
};

type RateRow = {
  hourlyRateCents?: number | null;
  vbRateCents?: number | null;
  linearRateCents?: number | null;
  footballRateCents?: number | null;
  wepAvRateCents?: number | null;
};

/** A position's rates from its row (or a person's own, each falling back to the position's). */
export const ratesOf = (own: RateRow | null | undefined, base?: RateRow | null): RateSet => ({
  hourly: own?.hourlyRateCents ?? base?.hourlyRateCents ?? null,
  vb: own?.vbRateCents ?? base?.vbRateCents ?? null,
  linear: own?.linearRateCents ?? base?.linearRateCents ?? null,
  football: own?.footballRateCents ?? base?.footballRateCents ?? null,
  wepav: own?.wepAvRateCents ?? base?.wepAvRateCents ?? null,
});
