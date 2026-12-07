// Pay Period Compare (walkthrough, Dec 7, Jake picked it): each employee's total against the last pay period, with big
// swings flagged before the Kronos download. A swing is a change of at least half of last period's pay and at least
// two units' worth, so small totals moving a few dollars aren't flagged.

export type PeriodChange = {
  personId: number;
  name: string;
  nowCents: number;
  lastCents: number;
  diffCents: number;
  /** "new": paid now, nothing last period. "gone": paid last period, nothing now. "up" / "down": a big swing. */
  flag: "new" | "gone" | "up" | "down" | null;
};

type Row = { personId: number; firstName: string; lastName: string; totalCents: number };

export const SWING_SHARE = 0.5;
export const SWING_UNITS = 2;

export function comparePeriods(now: Row[], last: Row[], unitDollars: number): PeriodChange[] {
  const before = new Map(last.map((r) => [r.personId, r]));
  const minCents = SWING_UNITS * unitDollars * 100;
  const flagOf = (nowCents: number, lastCents: number): PeriodChange["flag"] => {
    if (lastCents <= 0) return nowCents > 0 ? "new" : null;
    if (nowCents <= 0) return "gone";
    const diff = nowCents - lastCents;
    if (Math.abs(diff) < minCents || Math.abs(diff) < lastCents * SWING_SHARE) return null;
    return diff > 0 ? "up" : "down";
  };
  const out: PeriodChange[] = now.map((r) => {
    const lastCents = before.get(r.personId)?.totalCents ?? 0;
    return {
      personId: r.personId,
      name: `${r.lastName}, ${r.firstName}`,
      nowCents: r.totalCents,
      lastCents,
      diffCents: r.totalCents - lastCents,
      flag: flagOf(r.totalCents, lastCents),
    };
  });
  const seen = new Set(now.map((r) => r.personId));
  for (const r of last)
    if (!seen.has(r.personId) && r.totalCents > 0)
      out.push({
        personId: r.personId,
        name: `${r.lastName}, ${r.firstName}`,
        nowCents: 0,
        lastCents: r.totalCents,
        diffCents: -r.totalCents,
        flag: "gone",
      });
  return out;
}
