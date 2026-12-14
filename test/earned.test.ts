import { beforeAll, describe, expect, it } from "vitest";
import { seedDepartment } from "./harness";

// What I've Earned (Jake, 2026-12-13): a student sees their own pay only for a pay period that has ended, is closed,
// and has every time sheet confirmed; only students see it; and it is off until an administrator turns it on.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let earned: typeof import("@/lib/earned");
let features: typeof import("@/lib/features");
let period: { from: string; to: string };
let setClosed: (day: string | null) => Promise<void>;

const punch = (personId: number, day: string, extra: { approved?: boolean; out?: boolean } = {}) =>
  d.db.insert(d.s.timePunches).values({
    personId,
    clockIn: `${day} 09:00:00`,
    clockOut: extra.out === false ? null : `${day} 12:00:00`,
    approvedAt: extra.approved === false ? null : `${day} 13:00:00`,
    positionId: d.camera.id,
    showTypeId: d.show.id,
  });

beforeAll(async () => {
  d = await seedDepartment();
  earned = await import("@/lib/earned");
  features = await import("@/lib/features");
  const { pickPeriod, DEFAULT_PERIOD_START } = await import("@/app/payroll/pay-period/totals");
  period = pickPeriod(undefined, DEFAULT_PERIOD_START);
  const { setLockedThrough } = await import("@/lib/payroll-rules");
  const { departmentForNew } = await import("@/lib/department");
  setClosed = async (day) => setLockedThrough(await departmentForNew(), day);
  await punch(d.ann.id, period.from);
  await punch(d.ben.id, period.from);
});

describe("What I've Earned", () => {
  it("is off until an administrator turns it on, and only for students", () => {
    expect(earned.seesEarned({ type: "student" })).toBe(false);
    features.setFeatures({ ...features.features(), earnings: true });
    expect(earned.seesEarned({ type: "student" })).toBe(true);
    for (const type of ["tes", "psc", "full_time"]) expect(earned.seesEarned({ type })).toBe(false);
  });

  it("shows nothing until the pay period is closed", async () => {
    await setClosed(null);
    const r = await earned.earnedFor(d.ann.id, "period", {});
    expect(r.periods).toEqual([]);
    expect(r.range).toBeNull();
    expect(r.totalCents).toBe(0);
  });

  it("shows only the student's own pay once the period is closed", async () => {
    await setClosed(period.to);
    const r = await earned.earnedFor(d.ann.id, "period", {});
    expect(r.periods).toHaveLength(1);
    expect(r.periods[0].lines.every((l) => l.personId === d.ann.id)).toBe(true);
    expect(r.totalHours).toBe(3);
    expect(r.totalCents).toBe(3750);
    // The month and the year to date add up the same closed period.
    expect((await earned.earnedFor(d.ann.id, "ytd", {})).totalCents).toBe(3750);
    expect((await earned.earnedFor(d.ann.id, "custom", { from: period.from, to: period.to })).totalCents).toBe(3750);
  });

  it("hides days outside closed pay periods", async () => {
    const r = await earned.earnedFor(d.ann.id, "ytd", {});
    expect(r.hiddenDays).toBe(true);
    expect(r.range!.to > period.to).toBe(true);
  });

  it("holds the period back while anyone's time sheet there is unconfirmed, and brings it back once confirmed", async () => {
    await punch(d.cal.id, period.from, { approved: false });
    const held = await earned.earnedFor(d.ann.id, "custom", { from: period.from, to: period.to });
    expect(held.periods).toEqual([]);
    expect(held.totalCents).toBe(0);
    const { isNull } = await import("drizzle-orm");
    await d.db
      .update(d.s.timePunches)
      .set({ approvedAt: `${period.from} 14:00:00` })
      .where(isNull(d.s.timePunches.approvedAt));
    expect((await earned.earnedFor(d.ann.id, "custom", { from: period.from, to: period.to })).totalCents).toBe(3750);
  });

  it("hides the period again when an administrator reopens it", async () => {
    await setClosed(null);
    expect((await earned.earnedFor(d.ann.id, "custom", { from: period.from, to: period.to })).periods).toEqual([]);
  });

  it("can check only the student's own time sheets instead, when an administrator picks that", async () => {
    const rules = await import("@/lib/rules");
    const ask = { from: period.from, to: period.to };
    await setClosed(period.to);
    await punch(d.cal.id, period.from, { approved: false });
    expect(rules.rules().earningsCheck).toBe("all");
    expect((await earned.earnedFor(d.ann.id, "custom", ask)).periods).toEqual([]);
    rules.setRules(rules.parseRules({ [rules.RULE_KEYS.earningsCheck]: "own" }));
    expect((await earned.earnedFor(d.ann.id, "custom", ask)).totalCents).toBe(3750);
    // Cal's own unconfirmed sheet still holds Cal's pay back.
    expect((await earned.earnedFor(d.cal.id, "custom", ask)).periods).toEqual([]);
    rules.setRules(rules.parseRules({}));
    await setClosed(null);
  });

  it("keeps the Dashboard link off until an administrator turns it on", () => {
    expect(features.DEFAULT_FEATURES.earningsDashboard).toBe(false);
  });
});
