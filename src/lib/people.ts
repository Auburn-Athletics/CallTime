import type { PersonType } from "@/db/schema";
import { dateLocale, today } from "@/lib/time";
import { rules } from "@/lib/rules";

export const PERSON_TYPE_LABEL: Record<PersonType, string> = {
  full_time: "Full-time",
  tes: "TES",
  student: "Student",
  psc: "PSC",
};

export const PERSON_TYPES = Object.keys(PERSON_TYPE_LABEL) as PersonType[];

// Expected graduation is picked by term (Jake, 2026-10-13) and stored as the
// first of its month: Spring = May, Summer = August, Fall = December.
// Graduation terms (Jake, 2026-11-01): each term's month is set in Admin settings › Scheduling
// (Spring May, Summer August, Fall December unless changed), and the list rolls forward with the years.
const termMonths = () => {
  const r = rules();
  return { Spring: r.gradSpring, Summer: r.gradSummer, Fall: r.gradFall } as const;
};

/**
 * The graduation terms to pick from, the current term through six years ahead, as { value: "YYYY-MM", label }.
 * Terms already over aren't offered (review, 2026-11-26); a saved one stays on the person's form.
 */
export function graduationTerms(day: string = today()) {
  const year = Number(day.slice(0, 4));
  const months = termMonths();
  const out: { value: string; label: string }[] = [];
  for (let y = year; y <= year + 6; y++)
    for (const term of Object.keys(months) as (keyof typeof months)[])
      out.push({ value: `${y}-${String(months[term]).padStart(2, "0")}`, label: `${term} ${y}` });
  return out.filter((t) => t.value >= day.slice(0, 7)).sort((a, b) => a.value.localeCompare(b.value));
}

/** "Fall 2027" for a stored graduation date ("2027-12-01" or "2027-12"); other months as "Jun 2027". */
export function graduationTerm(d: string | null | undefined) {
  if (!d) return "";
  const [year, month] = d.split("-").map(Number);
  const months = termMonths();
  const term = (Object.keys(months) as (keyof typeof months)[]).find((t) => months[t] === month);
  if (term) return `${term} ${year}`;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(dateLocale(), { month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * Whether someone can be crewed in a position on a show type: approved for
 * that position at that show level (Jake, 2026-10-13). Games with no show type
 * only need the position. Given the game's day, it also needs the position's
 * required certifications to be current that day (see certCurrent).
 */
export const worksAt = (
  p: { positionIds: number[]; levelKeys: string[]; certUntil?: CertUntil },
  positionId: number,
  showTypeId: number | null | undefined,
  day?: string,
) =>
  p.positionIds.includes(positionId) &&
  (showTypeId == null || p.levelKeys.includes(`${positionId}:${showTypeId}`)) &&
  (day == null || certCurrent(p, positionId, day));

/**
 * For each position that requires certifications: the last day all of this
 * person's are good ("" when one is missing, null when none of them expire).
 * Positions with no requirement aren't listed.
 */
export type CertUntil = Record<number, string | null>;

/** Whether someone's certifications for a position are current on `day` ("YYYY-MM-DD"). */
export function certCurrent(p: { certUntil?: CertUntil }, positionId: number, day: string) {
  const until = p.certUntil?.[positionId];
  if (until === undefined || until === null) return true;
  return until !== "" && day.slice(0, 10) <= until;
}

// Birthdays are month and day only (security review, 2026-11-18): the year is never asked for. They're
// stored as a date in the year 2000, a leap year so Feb 29 fits; only the month and day are ever read.
export const BIRTHDAY_YEAR = 2000;

/** "2000-MM-DD" from a month (1-12) and day, or null when either is missing or the day doesn't exist. */
export function birthdayOf(month: unknown, day: unknown): string | null {
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(m) || !Number.isInteger(d) || m < 1 || m > 12 || d < 1) return null;
  if (d > new Date(Date.UTC(BIRTHDAY_YEAR, m, 0)).getUTCDate()) return null;
  return `${BIRTHDAY_YEAR}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Any "YYYY-MM-DD" birthday with its year dropped (moved into BIRTHDAY_YEAR). */
export const birthdayWithoutYear = (date: string | null | undefined) => (date ? birthdayOf(date.slice(5, 7), date.slice(8, 10)) : null);
