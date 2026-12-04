import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { form, seedDepartment, signInAs } from "./harness";

// Security review (2026-11-18): payroll, the time clock and approvals. Nobody approves or changes their own time,
// leave, pickups or swaps (the only administrator excepted); pay rates for your own position are an administrator's;
// clock times can't overlap; a closed pay period can't change; clocking someone in or out says which; the repeated
// hour when clocks fall back is read right; hours over 40 a week are shown; and the activity log says what changed.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let time: typeof import("@/lib/time");

/** Sam gets a role built on Scheduler with every administrator job, scheduling Camera only. */
async function makeSamACrewChief() {
  const [chief] = await d.db
    .insert(d.s.customRoles)
    .values({ name: "Crew Chief", base: "scheduler", powers: ["timeClock", "payroll", "requests", "leave"] })
    .returning();
  await d.db.update(d.s.people).set({ customRoleId: chief.id }).where(eq(d.s.people.id, d.sched.id));
  await d.db.update(d.s.departmentMembers).set({ customRoleId: chief.id }).where(eq(d.s.departmentMembers.personId, d.sched.id));
  await d.db.insert(d.s.schedulerPositions).values({ personId: d.sched.id, positionId: d.camera.id });
}

const punch = async (personId: number, clockIn: string, clockOut: string | null, extra: Partial<typeof d.s.timePunches.$inferInsert> = {}) =>
  (
    await d.db
      .insert(d.s.timePunches)
      .values({ personId, clockIn, clockOut, ...extra })
      .returning()
  )[0];

const punchById = async (id: number) => (await d.db.select().from(d.s.timePunches).where(eq(d.s.timePunches.id, id)))[0];

const lastAudit = async (action: string) => {
  const rows = await d.db.select().from(d.s.auditLog).where(eq(d.s.auditLog.action, action));
  return rows.at(-1)?.summary ?? "";
};

let zed: { id: number };
/** A second active administrator, so nobody is the only one. */
async function addSecondAdmin() {
  [zed] = await d.db
    .insert(d.s.people)
    .values({ firstName: "Zed", lastName: "Tester", email: "zed@example.edu", type: "full_time", role: "admin" })
    .returning();
}

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  time = await import("@/lib/time");
  await makeSamACrewChief();
});

describe("own time and approvals", () => {
  it("skips your own clock time when approving, and says how many", async () => {
    const mine = await punch(d.sched.id, "2026-10-05 09:00:00", "2026-10-05 12:00:00");
    const anns = await punch(d.ann.id, "2026-10-05 09:00:00", "2026-10-05 12:00:00");
    await signInAs(d.sched.id);
    const r = await actions.approvePunches(form({ punchIds: [mine.id, anns.id] }));
    expect(r?.ok).toMatch(/Approved 1 clock time\. Skipped 1 of your own/);
    expect((await punchById(mine.id)).approvedAt).toBeNull();
    expect((await punchById(anns.id)).approvedAt).not.toBeNull();
    expect(await lastAudit("punch.approved")).toMatch(/^Approved Ann Tester's clock time, Mon, Oct 5 9a – 12p \(3\.00 hrs\)\.$/);
    // Only your own: an error.
    expect((await actions.approvePunches(form({ punchIds: [mine.id] })))?.error).toMatch(/your own/);
  });

  it("blocks editing, deleting, adding and clocking your own time", async () => {
    const mine = await punch(d.sched.id, "2026-10-06 09:00:00", "2026-10-06 12:00:00", { approvedAt: "2026-10-07 09:00:00" });
    await signInAs(d.sched.id);
    expect((await actions.updatePunch(form({ punchId: mine.id, clockIn: "2026-10-06T08:00", clockOut: "2026-10-06T12:00" })))?.error).toMatch(/own/);
    expect((await actions.deletePunch(form({ punchId: mine.id })))?.error).toMatch(/own/);
    expect((await actions.unapprovePunch(form({ punchId: mine.id })))?.error).toMatch(/own/);
    expect((await actions.clockForPerson(form({ personId: d.sched.id, intent: "in" })))?.error).toMatch(/own/);
    const added = await actions.addClockTime(
      null,
      form({ personId: d.sched.id, showTypeId: d.show.id, positionId: d.office.id, clockIn: "2026-10-08T09:00", clockOut: "2026-10-08T17:00" }),
    );
    expect(added.error).toMatch(/own/);
    expect((await punchById(mine.id)).clockIn).toBe("2026-10-06 09:00:00");
  });

  it("lets the only administrator approve their own time, but not once there's another", async () => {
    const mine = await punch(d.admin.id, "2026-10-05 13:00:00", "2026-10-05 15:00:00");
    await signInAs(d.admin.id);
    expect((await actions.approvePunches(form({ punchIds: [mine.id] })))?.ok).toMatch(/Approved 1/);
    const again = await punch(d.admin.id, "2026-10-06 13:00:00", "2026-10-06 15:00:00");
    await addSecondAdmin();
    expect((await actions.approvePunches(form({ punchIds: [again.id] })))?.error).toMatch(/your own/);
    // An inactive administrator doesn't count.
    await d.db.update(d.s.people).set({ active: false }).where(eq(d.s.people.id, zed.id));
    expect((await actions.approvePunches(form({ punchIds: [again.id] })))?.ok).toMatch(/Approved 1/);
    await d.db.update(d.s.people).set({ active: true }).where(eq(d.s.people.id, zed.id));
  });

  it("blocks approving your own leave, pickup or swap, and pickups outside your scope", async () => {
    await signInAs(d.sched.id);
    const [leave] = await d.db
      .insert(d.s.leaveRequests)
      .values({ personId: d.sched.id, startDay: "2026-12-01", endDay: "2026-12-02", createdAt: "2026-11-01 08:00:00" })
      .returning();
    await expect(actions.approveLeave(form({ id: leave.id }))).rejects.toThrow(/own leave/);
    await expect(actions.denyLeave(form({ id: leave.id }))).rejects.toThrow(/own leave/);
    expect((await d.db.select().from(d.s.leaveRequests).where(eq(d.s.leaveRequests.id, leave.id)))[0].status).toBe("pending");

    const [game] = await d.db
      .insert(d.s.events)
      .values({
        title: "Future game",
        showTypeId: d.show.id,
        callTime: "2026-12-05 17:00:00",
        startsAt: "2026-12-05 18:00:00",
        endsAt: "2026-12-05 21:00:00",
      })
      .returning();
    const [own, outside] = await d.db
      .insert(d.s.pickupRequests)
      .values([
        { personId: d.sched.id, eventId: game.id, positionId: d.camera.id, createdAt: "2026-11-01 08:00:00" },
        { personId: d.ann.id, eventId: game.id, positionId: d.director.id, createdAt: "2026-11-01 08:00:00" },
      ])
      .returning();
    expect((await actions.approvePickup(null, form({ id: own.id })))?.error).toMatch(/your own shift or for yourself/);
    expect((await actions.approvePickup(null, form({ id: outside.id })))?.error).toMatch(/Full-Time Staff permissions/);
    const status = async (id: number) => (await d.db.select().from(d.s.pickupRequests).where(eq(d.s.pickupRequests.id, id)))[0].status;
    expect(await status(own.id)).toBe("pending");

    const [a, b] = await d.db
      .insert(d.s.shifts)
      .values([
        { eventId: game.id, positionId: d.camera.id, personId: d.sched.id, status: "confirmed", startsAt: game.startsAt, endsAt: game.endsAt },
        { eventId: game.id, positionId: d.camera.id, personId: d.ann.id, status: "confirmed", startsAt: game.startsAt, endsAt: game.endsAt },
      ])
      .returning();
    const swaps = await import("@/app/swap-actions");
    const [swap] = await d.db
      .insert(d.s.shiftSwaps)
      .values({
        requesterId: d.ann.id,
        partnerId: d.sched.id,
        fromShiftId: b.id,
        toShiftId: a.id,
        status: "accepted",
        createdAt: "2026-11-01 08:00:00",
      })
      .returning();
    expect((await swaps.approveSwap(null, form({ id: swap.id })))?.error).toMatch(/part of/);
  });
});

describe("pay rates", () => {
  it("keeps someone with Payroll off their own position's rate and off Apply to staff", async () => {
    await signInAs(d.sched.id);
    expect((await actions.setPositionRate(null, form({ positionId: d.office.id, rate: "30", tes: "30" })))?.error).toMatch(/position you work/);
    expect((await actions.setPositionRate(null, form({ positionId: d.camera.id, rate: "14", applyToStaff: "on" })))?.error).toMatch(
      /Only administrators/,
    );
    expect((await actions.setPositionRate(null, form({ positionId: d.camera.id, rate: "14" })))?.ok).toBe("Saved.");
    expect(await lastAudit("rates.changed")).toBe("Changed Camera's pay rates: Digital (amounts aren't kept in the log).");
    const { saveGamePay } = await import("@/app/events/[id]/game-pay-actions");
    const [game] = await d.db
      .insert(d.s.events)
      .values({
        title: "Rate game",
        showTypeId: d.show.id,
        callTime: "2026-12-06 17:00:00",
        startsAt: "2026-12-06 18:00:00",
        endsAt: "2026-12-06 21:00:00",
      })
      .returning();
    expect((await saveGamePay(null, form({ eventId: game.id, positionId: [d.office.id], [`rate_${d.office.id}`]: "50" }))).error).toMatch(
      /position you work/,
    );
    expect((await saveGamePay(null, form({ eventId: game.id, positionId: [d.camera.id], [`rate_${d.camera.id}`]: "20" }))).ok).toMatch(/Saved/);
    expect(await lastAudit("pay.game_rate")).toBe(
      "Pay for This Game on Rate game: Camera set to its own rate for this game (amounts aren't kept in the log).",
    );

    // Administrators can do both.
    await signInAs(d.admin.id);
    const r = await actions.setPositionRate(null, form({ positionId: d.camera.id, rate: "15", applyToStaff: "on" }));
    expect(r?.ok).toMatch(/updated 3 people/);
    expect(await lastAudit("rates.changed")).toBe(
      "Changed Camera's pay rates: Digital (amounts aren't kept in the log), and gave them to 3 people with the position.",
    );
  });
});

describe("overlapping clock times", () => {
  it("rejects adding, editing or clocking in over existing time", async () => {
    await signInAs(d.admin.id);
    await punch(d.ben.id, "2026-10-12 09:00:00", "2026-10-12 12:00:00");
    const add = (clockIn: string, clockOut: string) =>
      actions.addClockTime(null, form({ personId: d.ben.id, showTypeId: d.show.id, positionId: d.camera.id, clockIn, clockOut }));
    expect((await add("2026-10-12T11:00", "2026-10-12T14:00")).error).toMatch(/overlaps/);
    expect((await add("2026-10-12T08:00", "2026-10-12T13:00")).error).toMatch(/overlaps/);
    // Back to back is fine.
    expect((await add("2026-10-12T12:00", "2026-10-12T14:00")).ok).toBe("Clock time added.");
    const [later] = await d.db.select().from(d.s.timePunches).where(eq(d.s.timePunches.clockIn, "2026-10-12 12:00:00"));
    expect((await actions.updatePunch(form({ punchId: later.id, clockIn: "2026-10-12T11:30", clockOut: "2026-10-12T14:00" })))?.error).toMatch(
      /overlap/,
    );
    expect((await punchById(later.id)).clockIn).toBe("2026-10-12 12:00:00");

    // Clocking in now when they have time typed in that runs past now.
    const now = time.nowLocal();
    await punch(d.cal.id, time.addMinutes(now, -60), time.addMinutes(now, 60));
    expect((await actions.clockForPerson(form({ personId: d.cal.id, intent: "in" })))?.error).toMatch(/runs past now/);
    expect((await d.db.select().from(d.s.timePunches).where(eq(d.s.timePunches.personId, d.cal.id))).length).toBe(1);
  });

  it("lists overlaps already saved on Fix Before Payroll", async () => {
    const { payrollChecks } = await import("@/lib/data/payroll-checks");
    await punch(d.cal.id, "2026-10-13 09:00:00", "2026-10-13 12:00:00");
    await punch(d.cal.id, "2026-10-13 11:00:00", "2026-10-13 13:00:00");
    const checks = await payrollChecks("2026-10-11", "2026-10-25");
    expect(checks.find((c) => c.id === "overlap")!.items.map((i) => [i.personId, i.day])).toEqual([[d.cal.id, "2026-10-13"]]);
  });
});

describe("clocking someone in or out by hand", () => {
  it("does what the button says, with the shift's position and show type", async () => {
    await signInAs(d.admin.id);
    const today = time.today();
    const [game] = await d.db
      .insert(d.s.events)
      .values({ title: "Tonight", showTypeId: d.show.id, callTime: `${today} 00:00:00`, startsAt: `${today} 00:00:00`, endsAt: `${today} 23:59:00` })
      .returning();
    const [shift] = await d.db
      .insert(d.s.shifts)
      .values({ eventId: game.id, positionId: d.camera.id, personId: d.ann.id, status: "confirmed", startsAt: game.startsAt, endsAt: game.endsAt })
      .returning();
    expect((await actions.clockForPerson(form({ personId: d.ann.id })))?.error).toMatch(/Pick Clock In or Clock Out/);
    expect((await actions.clockForPerson(form({ personId: d.ann.id, intent: "out" })))?.error).toMatch(/isn't on the clock/);
    expect((await actions.clockForPerson(form({ personId: d.ann.id, intent: "in" })))?.ok).toMatch(/Clocked Ann Tester in/);
    // A second tap on Clock In doesn't clock them out.
    expect((await actions.clockForPerson(form({ personId: d.ann.id, intent: "in" })))?.error).toMatch(/already on the clock/);
    const [open] = await d.db.select().from(d.s.timePunches).where(eq(d.s.timePunches.shiftId, shift.id));
    expect(open).toMatchObject({ positionId: d.camera.id, showTypeId: d.show.id, clockOut: null, source: "scheduler" });
    expect(open.clockInOffset).toBe(-360); // November in Chicago: CST
    expect((await actions.clockForPerson(form({ personId: d.ann.id, intent: "out" })))?.ok).toMatch(/out/);
    expect((await punchById(open.id)).clockOut).not.toBeNull();
    expect((await actions.clockForPerson(form({ personId: d.ann.id, intent: "out" })))?.error).toMatch(/isn't on the clock/);
  });
});

describe("errors the admin sees", () => {
  it("says why a fix wasn't saved", async () => {
    await signInAs(d.admin.id);
    const p = await punch(d.ben.id, "2026-10-14 09:00:00", "2026-10-14 12:00:00");
    expect((await actions.updatePunch(form({ punchId: p.id, clockIn: "2026-10-14T12:00", clockOut: "2026-10-14T09:00" })))?.error).toMatch(
      /after clock in/,
    );
    expect((await actions.updatePunch(form({ punchId: p.id, clockIn: "yesterday", clockOut: "2026-10-14T12:00" })))?.error).toMatch(/date and time/);
    expect((await actions.updatePunch(form({ punchId: p.id, clockIn: "2026-02-31T09:00" })))?.error).toMatch(/date and time/);
    // Emptying the clock-out while they're on the clock elsewhere: open time runs until now, so it overlaps.
    const open = await punch(d.ben.id, "2026-10-15 09:00:00", null);
    expect((await actions.updatePunch(form({ punchId: p.id, clockIn: "2026-10-14T09:00", clockOut: "" })))?.error).toMatch(/overlap/);
    await d.db.delete(d.s.timePunches).where(eq(d.s.timePunches.id, open.id));
    expect((await actions.updatePunch(form({ punchId: p.id, clockIn: "2026-10-14T08:30", clockOut: "2026-10-14T12:00" })))?.ok).toBe("Saved.");
    expect(await lastAudit("punch.edited")).toBe(
      "Changed Ben Tester's clock time from Wed, Oct 14 9a – 12p (3.00 hrs) to Wed, Oct 14 8:30a – 12p (3.50 hrs).",
    );
  });
});

describe("closing a pay period", () => {
  it("stops changes to its clock times until an administrator reopens it", async () => {
    const lock = await import("@/app/payroll/pay-period/lock-actions");
    await signInAs(d.sched.id);
    await expect(lock.setPayPeriodLock(null, form({ through: "2026-09-30" }))).rejects.toThrow(/permission/);
    await signInAs(d.admin.id);
    expect((await lock.setPayPeriodLock(null, form({ through: time.today() })))?.error).toMatch(/ended/);
    const p = await punch(d.ben.id, "2026-09-20 09:00:00", "2026-09-20 12:00:00");
    expect((await lock.setPayPeriodLock(null, form({ through: "2026-09-30" })))?.ok).toMatch(/Closed through/);
    expect(await lastAudit("payroll.closed")).toMatch(/Closed pay periods through Wed, Sep 30/);

    expect((await actions.approvePunches(form({ punchIds: [p.id] })))?.error).toMatch(/1 in a closed pay period/);
    expect((await actions.updatePunch(form({ punchId: p.id, clockIn: "2026-09-20T08:00", clockOut: "2026-09-20T12:00" })))?.error).toMatch(/closed/);
    expect((await actions.deletePunch(form({ punchId: p.id })))?.error).toMatch(/closed/);
    const added = await actions.addClockTime(
      null,
      form({ personId: d.ben.id, showTypeId: d.show.id, positionId: d.camera.id, clockIn: "2026-09-21T09:00", clockOut: "2026-09-21T10:00" }),
    );
    expect(added.error).toMatch(/closed/);
    // Moving a later punch into the closed period isn't allowed either.
    const q = await punch(d.ben.id, "2026-10-20 09:00:00", "2026-10-20 12:00:00");
    expect((await actions.updatePunch(form({ punchId: q.id, clockIn: "2026-09-29T09:00", clockOut: "2026-09-29T12:00" })))?.error).toMatch(/closed/);

    expect((await lock.setPayPeriodLock(null, form({ through: "2026-09-15" })))?.ok).toBe("Reopened.");
    expect(await lastAudit("payroll.reopened")).toMatch(/now closed through Tue, Sep 15 \(they were closed through Wed, Sep 30\)/);
    expect((await actions.approvePunches(form({ punchIds: [p.id] })))?.ok).toMatch(/Approved 1/);
    expect((await actions.unapprovePunch(form({ punchId: p.id })))?.ok).toMatch(/taken back/);
    await lock.setPayPeriodLock(null, form({ through: "" }));
  });
});

describe("the night clocks fall back", () => {
  it("counts the second pass of the repeated hour", async () => {
    const { workedHours } = await import("@/lib/clock");
    // Sunday 2026-11-01 in Chicago: 1:30 AM CDT, then an hour later 1:30 AM CST again.
    const night = { clockIn: "2026-11-01 01:30:00", clockOut: "2026-11-01 03:00:00" };
    expect(workedHours(night, night.clockOut)).toBeCloseTo(2.5); // read as the first pass, as before
    expect(workedHours({ ...night, clockInOffset: -360, clockOutOffset: -360 }, night.clockOut)).toBeCloseTo(1.5);
    expect(workedHours({ ...night, clockInOffset: -300, clockOutOffset: -360 }, night.clockOut)).toBeCloseTo(2.5);
    expect(time.repeatedOffsets("2026-11-01 01:30:00")).toEqual({ first: -300, second: -360 });
    expect(time.isRepeatedTime("2026-11-01 02:30:00")).toBe(false);
    expect(time.isRepeatedTime("2026-03-08 02:30:00")).toBe(false); // skipped in spring, not repeated
    expect(time.instantAt("2026-11-01 01:30:00", -360) - time.instantAt("2026-11-01 01:30:00")).toBe(3_600_000);
  });

  it("lets an administrator say a typed time was the second pass, and flags the ones that don't say", async () => {
    await signInAs(d.admin.id);
    const base = { personId: d.cal.id, showTypeId: d.show.id, positionId: d.camera.id, clockOut: "2026-11-01T03:00" };
    expect((await actions.addClockTime(null, form({ ...base, clockIn: "2026-11-01T01:30", clockInSecondPass: "on" }))).ok).toBeTruthy();
    const [p] = await d.db.select().from(d.s.timePunches).where(eq(d.s.timePunches.clockIn, "2026-11-01 01:30:00"));
    expect(p.clockInOffset).toBe(-360);
    expect(await lastAudit("punch.added")).toMatch(/\(1\.50 hrs\)/);

    await punch(d.ben.id, "2026-11-01 01:15:00", "2026-11-01 04:00:00");
    const { payrollChecks } = await import("@/lib/data/payroll-checks");
    const dst = (await payrollChecks("2026-10-25", "2026-11-08")).find((c) => c.id === "dst")!;
    expect(dst.fix).toMatch(/Time falls in the repeated daylight-saving hour; check it/);
    expect(dst.items.map((i) => i.personId)).toEqual([d.ben.id]);
  });

  it("lets the Fix form say an edited time was the second pass, or take that back", async () => {
    await signInAs(d.admin.id);
    const p = await punch(d.ann.id, "2026-11-01 01:40:00", "2026-11-01 03:00:00");
    const fix = (extra: Record<string, string>) =>
      actions.updatePunch(form({ punchId: p.id, clockIn: "2026-11-01T01:40", clockOut: "2026-11-01T03:00", notes: "", ...extra }));
    const offset = async () => (await d.db.select().from(d.s.timePunches).where(eq(d.s.timePunches.id, p.id)))[0].clockInOffset;
    expect((await fix({ clockInSecondPassShown: "1", clockInSecondPass: "on" }))?.ok).toBeTruthy();
    expect(await offset()).toBe(-360);
    // The box shown and left unchecked means the first time through.
    expect((await fix({ clockInSecondPassShown: "1" }))?.ok).toBeTruthy();
    expect(await offset()).toBeNull();
  });
});

describe("hours over 40 a week", () => {
  it("counts a week split across two pay periods once, whole, in the period it ends in", async () => {
    await signInAs(d.admin.id);
    const { periodTotals } = await import("@/app/payroll/pay-period/totals");
    // Sunday Dec 6 to Saturday Dec 12, 2026: Ben works 3 x 9 h before Dec 9 and 2 x 9 h from Dec 9 on (45 h).
    const ids: number[] = [];
    for (const day of ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"])
      ids.push((await punch(d.ben.id, `${day} 08:00:00`, `${day} 17:00:00`, { positionId: d.camera.id, showTypeId: d.show.id })).id);
    expect((await actions.approvePunches(form({ punchIds: ids })))?.ok).toMatch(/Approved 5/);
    const ben = async (from: string, end: string) => (await periodTotals(from, end)).rows.find((r) => r.personId === d.ben.id);
    expect((await ben("2026-11-25", "2026-12-09"))?.hoursOver40 ?? 0).toBe(0); // the week ends in the next period
    expect((await ben("2026-12-09", "2026-12-23"))?.hoursOver40).toBeCloseTo(5);
  });

  it("shows in the pay period download and on Fix Before Payroll, without changing pay", async () => {
    await signInAs(d.admin.id);
    const { hoursOver40 } = await import("@/lib/pay-period");
    // Sunday Oct 18 to Saturday Oct 24, 2026: five 9-hour days for Ann is 45 hours.
    const ids: number[] = [];
    for (const day of ["2026-10-18", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22"])
      ids.push((await punch(d.ann.id, `${day} 08:00:00`, `${day} 17:00:00`, { positionId: d.camera.id, showTypeId: d.show.id })).id);
    // The next week (starting Sunday Oct 25) is its own week.
    ids.push((await punch(d.ann.id, "2026-10-25 08:00:00", "2026-10-25 17:00:00", { positionId: d.camera.id, showTypeId: d.show.id })).id);
    expect((await actions.approvePunches(form({ punchIds: ids })))?.ok).toMatch(/Approved 6/);

    const punches = await d.db.select().from(d.s.timePunches).where(eq(d.s.timePunches.personId, d.ann.id));
    expect(
      hoursOver40(
        punches.filter((p) => p.clockIn >= "2026-10-18"),
        "",
      ),
    ).toEqual([{ personId: d.ann.id, week: "2026-10-18", hours: 45, over: 5 }]);
    const { periodTotals } = await import("@/app/payroll/pay-period/totals");
    const { rows } = await periodTotals("2026-10-18", "2026-11-01");
    const ann = rows.find((r) => r.personId === d.ann.id)!;
    expect(ann.hoursOver40).toBeCloseTo(5);
    // Pay is still hours × her rate ($15.00, given to Camera staff above) for all 54 hours.
    expect(ann.timesheets.hours).toBeCloseTo(54);
    expect(ann.timesheets.pay).toBe(54 * 1500);

    const { payrollChecks } = await import("@/lib/data/payroll-checks");
    const overtime = (await payrollChecks("2026-10-18", "2026-11-01")).find((c) => c.id === "overtime")!;
    expect(overtime.items.map((i) => [i.personId, i.day])).toEqual([[d.ann.id, "2026-10-18"]]);
    expect(overtime.items[0].detail).toMatch(/45 hrs worked, 5 over 40/);
  });
});
