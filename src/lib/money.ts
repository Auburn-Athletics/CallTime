/** "$15.50", "15.5" or "15" as cents; "" as null; anything else as undefined (invalid). */
export function parseRate(input: string): number | null | undefined {
  const s = input.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!s) return null;
  if (!/^\d{1,4}(\.\d{0,2})?$/.test(s)) return undefined;
  return Math.round(Number(s) * 100);
}

/** Cents as "$15.50". */
export const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Cents as the plain "15.50" an input box shows. */
export const rateInput = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(2));

/** "$15.50/hr · $75.00 flat", either part alone, or "No rate set". */
export const ratesLabel = (hourly: number | null | undefined, flat: number | null | undefined) =>
  [hourly != null && `${money(hourly)}/hr`, flat != null && `${money(flat)} flat`].filter(Boolean).join(" · ") || "No rate set";
