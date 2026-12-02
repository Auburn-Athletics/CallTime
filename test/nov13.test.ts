import { beforeAll, describe, expect, it } from "vitest";
import { seedDepartment } from "./harness";

// Jake, 2026-11-13 (from the UKG review): Fix Before Payroll, tardy warnings at 3 a semester,
// and the Dashboard's Close to Hour Limits and No Shift in 2+ Weeks panels.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let time: typeof import("@/lib/time");
let tardies: typeof import("@/lib/tardies");

/** A published shift for someone on `day` from `start` to `end` (HH:MM), with an optional clock-in. */
async function shift(personId: number, day: string, start: string, end: string, clockIn?: string, clockOut?: string) {
  const [e] = await d.db
    .insert(d.s.events)
    .values({
      title: `Game ${day} ${start}`,
      showTypeId: d.show.id,
      callTime: `${day} ${start}:00`,
      startsAt: `${day} ${start}:00`,
      endsAt: `${day} ${end}:00`,
    })
    .returning();
  const [s] = await d.db
    .insert(d.s.shifts)
    .values({
      eventId: e.id,
      positionId: d.camera.id,
      personId,
      status: "confirmed",
      startsAt: `${day} ${start}:00`,
      endsAt: `${day} ${end}:00`,
      publishedAt: `${day} 00:00:00`,
    })
    .returning();
  if (clockIn)
    await d.db
      .insert(d.s.timePunches)
      .values({ personId, shiftId: s.id, clockIn: `${day} ${clockIn}:00`, clockOut: clockOut === undefined ? null : `${day} ${clockOut}:00` });
  return s;
}

beforeAll(async () => {
  d = await seedDepartment();
  time = await import("@/lib/time");
  tardies = await import("@/lib/tardies");
});

describe("tardies", () => {
  it("knows the semester and warns at every third", () => {
    expect(tardies.termOf("2026-11-13")).toEqual({ label: "Fall 2026", from: "2026-08-01", end: "2027-01-01" });
    expect(tardies.termOf("2027-03-02").label).toBe("Spring 2027");
    expect(tardies.termOf("2027-07-31").label).toBe("Summer 2027");
    expect([1, 2, 3, 4, 6].map(tardies.warnsAt)).toEqual([false, false, true, false, true]);
    expect(tardies.isTardy(2, { from: 2, to: 10 })).toBe(true);
    expect(tardies.isTardy(11, { from: 2, to: 10 })).toBe(false);
    expect(tardies.isTardy(1, { from: 2, to: 10 })).toBe(false);
  });

  it("counts 2 to 10 minutes late, and warns Ann and the administrators at the third", async () => {
    const { warnAfterClockIn } = await import("@/lib/tardy-warning");
    const { tardiesInTerm } = await import("@/lib/data/attendance");
    const term = tardies.termOf(time.today());
    const day = (n: number) => time.addDays(term.from, n);
    await shift(d.ann.id, day(1), "18:00", "21:00", "18:05", "21:00"); // tardy
    await shift(d.ann.id, day(2), "18:00", "21:00", "18:15", "21:00"); // too late to be a tardy
    await shift(d.ann.id, day(3), "18:00", "21:00", "18:01", "21:00"); // under 2 minutes
    await shift(d.ann.id, day(4), "18:00", "21:00", "18:10", "21:00"); // tardy
    expect((await tardiesInTerm(d.ann.id, day(4))).tardies.map((t) => t.minutes)).toEqual([5, 10]);

    const notes = async (personId: number) =>
      (await d.db.select().from(d.s.notifications)).filter((n) => n.personId === personId && /late/.test(n.message));
    // An on-time clock-in sends nothing.
    await warnAfterClockIn(d.ann, `${day(4)} 18:00:00`, `${day(4)} 18:00:00`);
    expect(await notes(d.ann.id)).toHaveLength(0);

    await shift(d.ann.id, day(5), "18:00", "21:00", "18:03", "21:00");
    await warnAfterClockIn(d.ann, `${day(5)} 18:03:00`, `${day(5)} 18:00:00`);
    expect((await notes(d.ann.id)).map((n) => n.message.split("\n")[0])).toEqual(["You've been late 3 times this semester"]);
    expect((await notes(d.admin.id))[0].message).toMatch(/^Ann Tester has 3 tardies/);
  });
});

describe("Fix Before Payroll and the admin Dashboard panels", () => {
  it("finds open clock-ins, unapproved time sheets and shifts nobody clocked in for", async () => {
    const { payrollChecks } = await import("@/lib/data/payroll-checks");
    const yesterday = time.addDays(time.today(), -1);
    await shift(d.ben.id, yesterday, "09:00", "12:00", "09:00"); // never clocked out
    await shift(d.cal.id, yesterday, "13:00", "16:00"); // no clock-in at all
    const checks = await payrollChecks(time.addDays(yesterday, -2), time.addDays(yesterday, 1));
    const count = (id: string) => checks.find((c) => c.id === id)!.items;
    expect(count("open").map((i) => i.personId)).toEqual([d.ben.id]);
    expect(count("noclock").map((i) => i.personId)).toEqual([d.cal.id]);
    expect(count("unapproved")).toHaveLength(0);
  });

  it("lists who is close to their hour limit and who hasn't had a shift, and how many shifts they were unavailable for", async () => {
    const { closeToHourLimits, idleStaff } = await import("@/lib/data/staff-watch");
    const day = time.today();
    // At least 18 of Ben's 20 student hours this week (yesterday's 3 count too when it's the same week).
    await shift(d.ben.id, day, "00:00", "18:00");
    const close = await closeToHourLimits(day);
    expect(close.map((r) => [r.person.id, r.limit])).toEqual([[d.ben.id, 20]]);
    expect(close[0].hours).toBeGreaterThanOrEqual(18);

    const [dee, eve] = await d.db
      .insert(d.s.people)
      .values([
        { firstName: "Dee", lastName: "Tester", email: "dee@example.edu", type: "student", role: "employee" },
        { firstName: "Eve", lastName: "Tester", email: "eve@example.edu", type: "student", role: "employee" },
      ])
      .returning();
    for (const p of [dee, eve]) await d.db.insert(d.s.personPositions).values({ personId: p.id, positionId: d.camera.id, hourlyRateCents: 1250 });
    // Eve asked for leave last week, so she isn't listed. Dee has never had a shift.
    await d.db
      .insert(d.s.leaveRequests)
      .values({ personId: eve.id, startDay: time.addDays(day, -7), endDay: time.addDays(day, -5), createdAt: `${day} 08:00:00` });
    const gameDay = time.addDays(day, -6);
    await d.db
      .insert(d.s.events)
      .values({ title: "Past Game", callTime: `${gameDay} 16:00:00`, startsAt: `${gameDay} 18:00:00`, endsAt: `${gameDay} 21:00:00` });
    const rows = await idleStaff(day);
    const idle = rows.map((r) => r.person.id);
    expect(idle).toContain(dee.id);
    expect(idle).toContain(eve.id);
    expect(idle).not.toContain(d.ben.id);
    const of = (id: number) => rows.find((r) => r.person.id === id)!;
    expect(of(eve.id).eventCount).toBeGreaterThanOrEqual(1);
    expect(of(eve.id).unavailableFor).toBeGreaterThanOrEqual(1);
    expect(of(dee.id).unavailableFor).toBe(0);
  });
});
