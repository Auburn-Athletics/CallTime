import { money } from "@/lib/money";

/**
 * How a show type pays, by its name: a show type with "linear" in it pays the
 * position's Linear rate per game, one with "football" in it pays the Football
 * rate per game, and everything else pays by the hour.
 */
export const RATE_KINDS = ["hourly", "linear", "football"] as const;
export type RateKind = (typeof RATE_KINDS)[number];

/** Column headings for the three rates. */
export const RATE_KIND_LABEL: Record<RateKind, string> = { hourly: "Per hour", linear: "Linear", football: "Football" };

export const payBasis = (showTypeName: string | null | undefined): RateKind =>
  /linear/i.test(showTypeName ?? "") ? "linear" : /football/i.test(showTypeName ?? "") ? "football" : "hourly";

/** A position's (or a person's) three rates in cents. */
export type RateSet = Record<RateKind, number | null | undefined>;

/** A rate in cents and which kind it is. */
export type Rate = { basis: RateKind; cents: number };

/** What a shift pays: the per-game amount, or hours times the hourly rate. */
export const payFor = (rate: Rate, hours: number) => (rate.basis === "hourly" ? Math.round(hours * rate.cents) : rate.cents);

/** "$15.50/hr", "$75.00 linear" or "$90.00 football". */
export const rateLabel = (rate: Rate) => `${money(rate.cents)}${rate.basis === "hourly" ? "/hr" : ` ${rate.basis}`}`;

/** "$15.50/hr · $75.00 linear · $90.00 football", whichever are set, or "No rate set". */
export const ratesLabel = (rates: RateSet) =>
  RATE_KINDS.flatMap((k) => (rates[k] == null ? [] : [rateLabel({ basis: k, cents: rates[k]! })])).join(" · ") || "No rate set";

/** The rate a show type pays out of a set. Null when that one isn't set. */
export const pickRate = (showTypeName: string | null | undefined, rates: RateSet): Rate | null => {
  const basis = payBasis(showTypeName);
  const cents = rates[basis];
  return cents == null ? null : { basis, cents };
};

/** A position's rates from its row (or a person's own, falling back to the position's). */
export const ratesOf = (
  own: { hourlyRateCents?: number | null; linearRateCents?: number | null; footballRateCents?: number | null } | null | undefined,
  base?: { hourlyRateCents?: number | null; linearRateCents?: number | null; footballRateCents?: number | null } | null,
): RateSet => ({
  hourly: own?.hourlyRateCents ?? base?.hourlyRateCents ?? null,
  linear: own?.linearRateCents ?? base?.linearRateCents ?? null,
  football: own?.footballRateCents ?? base?.footballRateCents ?? null,
});
