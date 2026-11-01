// Certifications (Jake, 2026-10-21), shared by pages and the server, so nothing here may be server-only.
import { dateLocale } from "@/lib/time";
import { rules } from "@/lib/rules";

/** Days before it expires that a certification counts as "expires soon" and the warning goes out (Admin settings, default 30). */
export const warnDays = () => rules().certWarnDays;

/** How long one can last, for the Lasts pick list. Empty means it never expires. */
export const VALID_MONTHS = [3, 6, 12, 24, 36, 48, 60];

export const lastsLabel = (months: number | null) =>
  months == null ? "Never expires" : months % 12 === 0 ? `${months / 12} ${months === 12 ? "year" : "years"}` : `${months} months`;

const dayMs = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));

/** Whole days from `from` to `to` ("YYYY-MM-DD"). */
export const daysUntil = (from: string, to: string) => Math.round((dayMs(to) - dayMs(from)) / 86_400_000);

/** The last day a certification earned on `earnedOn` is good for: `months` later, less a day. */
export function expiresFrom(earnedOn: string, months: number) {
  const y = Number(earnedOn.slice(0, 4));
  const m = Number(earnedOn.slice(5, 7)) - 1 + months;
  const d = Number(earnedOn.slice(8, 10));
  // The same day of the month, or the month's last day when it's shorter (Jan 31 + 1 month = Feb 28).
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, m, Math.min(d, last)) - 86_400_000);
  return t.toISOString().slice(0, 10);
}

export type CertStatus = "current" | "soon" | "expired" | "missing";

/** Where a certification stands on `day`: good, within warnDays() of expiring, or past it. */
export function certStatus(expiresOn: string | null, day: string): Exclude<CertStatus, "missing"> {
  if (!expiresOn) return "current";
  if (expiresOn < day) return "expired";
  return daysUntil(day, expiresOn) <= warnDays() ? "soon" : "current";
}

export const STATUS_STYLE: Record<CertStatus, string> = {
  current: "bg-emerald-50 text-emerald-800",
  soon: "bg-amber-50 text-amber-900",
  expired: "bg-red-50 text-red-800",
  missing: "bg-slate-100 text-slate-700",
};

/** "Current", "Expires in 12 days", "Expired" or "Missing", for a status pill. */
export function statusText(status: CertStatus, expiresOn: string | null, day: string) {
  if (status === "soon" && expiresOn) {
    const n = daysUntil(day, expiresOn);
    return n === 0 ? "Expires today" : `Expires in ${n} ${n === 1 ? "day" : "days"}`;
  }
  return { current: "Current", soon: "Expires soon", expired: "Expired", missing: "Missing" }[status];
}

/** "Nov 1, 2026": certification dates are often years off, so they always show the year. */
export const certDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(dateLocale(), { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
