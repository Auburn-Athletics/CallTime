import { money } from "@/lib/money";
import { features } from "@/lib/features";
import { isDemo } from "@/lib/demo-mode";
import { isPaid } from "@/lib/employee-types";

/**
 * How a show type pays. Payroll › Show Type Rates (Jake, 2026-10-21) names the
 * rate types, says which are paid by the hour, adds the department's own, and
 * picks the rate type for each show type. A show type with none picked goes by
 * its name: "linear" pays the position's Linear rate per game, "football" its
 * Football rate per game, "videoboard" (or "VB") its VB rate per hour, "WEP-AV"
 * its WEP-AV rate per hour, and everything else its Digital rate per hour.
 */
export const BUILT_IN_RATES = ["hourly", "vb", "linear", "football", "wepav"] as const;
/** A built-in rate type, or one the department added ("c1", "c2"…). */
export type RateKind = string;

export type RateType = { key: RateKind; name: string | null; perHour: boolean };
/** The rate types in order, and the rate type each show type picked, by its name in lowercase. */
export type PayConfig = { types: RateType[]; showTypes: Record<string, RateKind> };

const DEFAULT_TYPES: RateType[] = [
  { key: "hourly", name: null, perHour: true },
  { key: "vb", name: null, perHour: true },
  { key: "linear", name: null, perHour: false },
  { key: "football", name: null, perHour: false },
  { key: "wepav", name: null, perHour: true },
];

// Loaded with the time settings (src/db/index.ts); the root layout hands the same to the browser.
const holder = globalThis as unknown as { __PAY?: PayConfig };
export const payConfig = (): PayConfig =>
  holder.__PAY?.types.length ? holder.__PAY : { types: DEFAULT_TYPES, showTypes: holder.__PAY?.showTypes ?? {} };
export function setPayConfig(c: PayConfig) {
  holder.__PAY = c;
}

/** Every rate type's key, in order. */
export const rateKinds = (): RateKind[] => payConfig().types.map((t) => t.key);
export const isBuiltInRate = (kind: RateKind) => (BUILT_IN_RATES as readonly string[]).includes(kind);
const typeOf = (kind: RateKind) => payConfig().types.find((t) => t.key === kind);

/**
 * The show type with its own rate (Jake, 2026-10-19): WEP-AV at Auburn, Special events on the demo site.
 * The root layout tells the browser which site it's on (globalThis.__DEMO), since DEMO_MODE is server-only.
 */
const ownRateDefault = () => (((globalThis as { __DEMO?: boolean }).__DEMO ?? isDemo()) ? "Special events" : "WEP-AV");
const ownRateMatch = (name: string) => (ownRateDefault() === "WEP-AV" ? /wep\W*av/i : /special\s*events?/i).test(name);
const BUILT_IN_NAME: Record<string, () => string> = {
  hourly: () => "Digital",
  vb: () => "VB",
  linear: () => "Linear",
  football: () => "Football",
  wepav: ownRateDefault,
};

/** A built-in rate type's own name ("Digital", "VB"…); null for the department's own. */
export const builtInRateName = (kind: RateKind) => BUILT_IN_NAME[kind]?.() ?? null;
/** A rate type's name: what the department called it, or the built-in name. */
export const rateName = (kind: RateKind) => typeOf(kind)?.name || builtInRateName(kind) || "Rate";
/** The WEP-AV rate type's name (Special events on the demo). */
export const ownRateName = () => rateName("wepav");

/** Whether a rate type is paid by the hour when employees clock in. */
export const hourlyType = (kind: RateKind) => typeOf(kind)?.perHour ?? false;

/**
 * Box headings for the rates. "hourly" is the Digital rate (the default for any other show type).
 * When employees don't clock in (Admin settings › Scheduling, Jake 2026-10-15) hourly rates are flat rates per game too.
 */
export const rateKindLabel = (kind: RateKind) => rateName(kind) + (hourlyType(kind) ? (features().clockIn ? " per hour" : " per game") : "");

/** Form field name for a rate's box (the Digital box predates the others and is "rate"). */
const BUILT_IN_FIELD: Record<string, string> = { hourly: "rate", vb: "vb", linear: "linear", football: "football", wepav: "wepav" };
export const rateField = (kind: RateKind) => BUILT_IN_FIELD[kind] ?? `rate_${kind}`;

/** Rates paid by the hour; the rest are paid once per game. With no clocking in, every rate is paid once per shift. */
export const perHour = (kind: RateKind) => features().clockIn && hourlyType(kind);

/** "Hourly", or "Flat" when employees don't clock in: the heading for an hourly-only position's rates. */
export const plainKind = () => (features().clockIn ? "Hourly" : "Flat");

/** "/hr" for an hourly rate, "/shift" when employees don't clock in and it's a flat rate. */
export const plainUnit = () => (features().clockIn ? "/hr" : "/shift");

/** The rate type a show type pays: the one picked on Show Type Rates, else one by its name. */
export const payBasis = (showTypeName: string | null | undefined): RateKind => {
  const name = showTypeName ?? "";
  const picked = payConfig().showTypes[name.trim().toLowerCase()];
  if (picked && typeOf(picked)) return picked;
  return guessBasis(name);
};

/** The rate type a show type's name points to, used when none is picked. */
export const guessBasis = (name: string): RateKind => {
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

const short = (kind: RateKind) => {
  const name = rateName(kind);
  return ` ${!typeOf(kind)?.name && (kind === "hourly" || kind === "linear" || kind === "football") ? name.toLowerCase() : name}`;
};

/** "$15.50/hr digital", "$14.00/hr VB", "$75.00 linear", "$90.00 football" or "$16.00/hr WEP-AV" (no "/hr" when employees don't clock in). */
export const rateLabel = (rate: Rate) =>
  `${money(rate.cents)}${rate.plain ? plainUnit() : `${perHour(rate.basis) ? "/hr" : ""}${short(rate.basis)}`}`;

/** Every rate that's set, joined with dots, or "No rate set". */
export const ratesLabel = (rates: RateSet) =>
  rateKinds()
    .flatMap((k) => (rates[k] == null ? [] : [rateLabel({ basis: k, cents: rates[k]! })]))
    .join(" · ") || "No rate set";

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
export const startingHourly = (p: HourlyOnly, personType: Who) =>
  kindOf(personType) === "tes" ? (p.tesRateCents ?? p.hourlyRateCents ?? null) : (p.hourlyRateCents ?? null);

/**
 * Who a rate is for: their kind (people.type), or their kind with their employee type, whose Paid setting
 * (Staff › Employee Types, Jake 2026-11-01) wins over what it works like.
 */
export type Who = string | null | undefined | { type: string | null | undefined; employeeTypeId?: number | null };
const kindOf = (w: Who) => (w && typeof w === "object" ? w.type : w);

/** Full-time staff aren't paid any of these rates for their shifts (Jake, 2026-10-13), so theirs show as $0. */
export const paysNothing = (w: Who) => !isPaid(kindOf(w), w && typeof w === "object" ? w.employeeTypeId : null);

/**
 * The rate a person is paid on a shift: $0 for full-time staff; a PSC's own
 * rate per hour when they have one (Jake, 2026-10-15); for an hourly-only
 * position their hourly rate (else the student or TES rate); otherwise the
 * rate the show type picks from their own rates or the position's.
 */
export const personRate = (
  personType: Who,
  showTypeName: string | null | undefined,
  own: RateRow | null | undefined,
  position: (HourlyOnly & RateRow) | null | undefined,
  pscRateCents?: number | null,
): Rate | null => {
  if (kindOf(personType) === "psc" && pscRateCents != null) return { basis: "hourly", cents: pscRateCents, plain: true };
  if (position?.hourlyOnly) {
    if (paysNothing(personType)) return { basis: "hourly", cents: 0, plain: true };
    const cents = own?.hourlyRateCents ?? startingHourly(position, personType);
    return cents == null ? null : { basis: "hourly", cents, plain: true };
  }
  return paysNothing(personType) ? { basis: payBasis(showTypeName), cents: 0 } : pickRate(showTypeName, ratesOf(own, position));
};

/**
 * A Pay for This Game rate (Jake, 2026-10-29): paid in the game's own rate type (per hour or per game),
 * in place of the person's and the position's rates. Full-time staff still aren't paid.
 */
export const gameRate = (personType: Who, showTypeName: string | null | undefined, position: HourlyOnly | null | undefined, cents: number): Rate =>
  position?.hourlyOnly
    ? { basis: "hourly", cents: paysNothing(personType) ? 0 : cents, plain: true }
    : { basis: payBasis(showTypeName), cents: paysNothing(personType) ? 0 : cents };

type RateRow = {
  hourlyRateCents?: number | null;
  vbRateCents?: number | null;
  linearRateCents?: number | null;
  footballRateCents?: number | null;
  wepAvRateCents?: number | null;
  /** The department's own rate types, by key. */
  extraRates?: Record<string, number> | null;
};

/** A position's rates from its row (or a person's own, each falling back to the position's). */
export const ratesOf = (own: RateRow | null | undefined, base?: RateRow | null): RateSet => {
  const set: RateSet = {
    hourly: own?.hourlyRateCents ?? base?.hourlyRateCents ?? null,
    vb: own?.vbRateCents ?? base?.vbRateCents ?? null,
    linear: own?.linearRateCents ?? base?.linearRateCents ?? null,
    football: own?.footballRateCents ?? base?.footballRateCents ?? null,
    wepav: own?.wepAvRateCents ?? base?.wepAvRateCents ?? null,
  };
  for (const k of rateKinds()) if (!isBuiltInRate(k)) set[k] = own?.extraRates?.[k] ?? base?.extraRates?.[k] ?? null;
  return set;
};
