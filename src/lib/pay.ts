import { money } from "@/lib/money";

/**
 * How a show type pays: a flat amount per game for linear and football
 * show types (any name containing "linear" or "football"), by the hour for
 * everything else.
 */
export type PayBasis = "hourly" | "flat";

export const payBasis = (showTypeName: string | null | undefined): PayBasis => (/linear|football/i.test(showTypeName ?? "") ? "flat" : "hourly");

/** A rate in cents and whether it's per hour or per game. */
export type Rate = { basis: PayBasis; cents: number };

/** What a shift pays: the flat amount, or hours times the hourly rate. */
export const payFor = (rate: Rate, hours: number) => (rate.basis === "flat" ? rate.cents : Math.round(hours * rate.cents));

/** "$15.50/hr" or "$75.00 flat". */
export const rateLabel = (rate: Rate) => `${money(rate.cents)}${rate.basis === "flat" ? " flat" : "/hr"}`;

/** Picks the rate for a show type from a position's (or person's) hourly and flat rates. */
export const pickRate = (
  showTypeName: string | null | undefined,
  hourlyCents: number | null | undefined,
  flatCents: number | null | undefined,
): Rate | null => {
  const basis = payBasis(showTypeName);
  const cents = basis === "flat" ? flatCents : hourlyCents;
  return cents == null ? null : { basis, cents };
};
