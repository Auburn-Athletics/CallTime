import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// The Dec 7 list (Jake): publish without notifying, hour limits everywhere, Past Shifts only after approval,
// cancelling leave, per-employee Accessibility Settings, and one timer format.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let tools: typeof import("@/app/schedule/tools-actions");
let time: typeof import("@/lib/time");

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  tools = await import("@/app/schedule/tools-actions");
  time = await import("@/lib/time");
});

const notes = async (personId: number) => (await d.db.select().from(d.s.notifications).where(eq(d.s.notifications.personId, personId))).length;

async function game(title: string, dayOffset: number, start = "17:00", end = "20:00") {
  await signInAs(d.admin.id);
  const day = time.addDays(time.today(), dayOffset);
  const to = await redirectOf(
    actions.createEvent(form({ title, showTypeId: d.show.id, day, start, end, [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: 1 })),
  );
  return { id: Number(to.split("/").pop()!.split("?")[0]), day };
}

describe("publishing", () => {
  it("counts the people a publish will notify, and can publish without telling anyone", async () => {
    const g = await game("Quiet Game", 30);
    await actions.saveCrew(null, form({ eventId: g.id, positionId: d.camera.id, personIds: [d.ann.id] }));
    const preview = await tools.publishPreview({ from: g.day, to: time.addDays(g.day, 1) });
    expect(preview.items[0].personIds).toEqual([d.ann.id]);
    const before = await notes(d.ann.id);
    const r = await tools.publishSchedule({ from: g.day, to: time.addDays(g.day, 1), notify: false });
    expect(r).toMatchObject({ shifts: 1, quiet: true });
    expect(await notes(d.ann.id)).toBe(before);
    const { getEvent } = await import("@/lib/data");
    expect((await getEvent(g.id))!.shifts.every((s) => s.publishedAt)).toBe(true);
  });

  it("notifies by default, and the crew picker can publish quietly too", async () => {
    const g = await game("Loud Game", 31);
    const before = await notes(d.ben.id);
    const r = await actions.saveCrew(null, form({ eventId: g.id, positionId: d.camera.id, personIds: [d.ben.id], intent: "publish" }));
    expect(r?.ok).toMatch(/notified/);
    expect(await notes(d.ben.id)).toBeGreaterThan(before);
    const q = await game("Hush Game", 32);
    const cal = await notes(d.cal.id);
    const quiet = await actions.saveCrew(
      null,
      form({ eventId: q.id, positionId: d.camera.id, personIds: [d.cal.id], intent: "publish", notify: "off" }),
    );
    expect(quiet?.ok).toBe("Published without notifying anyone.");
    expect(await notes(d.cal.id)).toBe(cal);
  });
});

describe("weekly hour limits hold everywhere", () => {
  it("overHourLimit counts hours already scheduled that week and shifts added together", async () => {
    const { overHourLimit } = await import("@/lib/data");
    await d.db.update(d.s.people).set({ weeklyHourLimit: 6 }).where(eq(d.s.people.id, d.cal.id));
    const day = time.addDays(time.today(), 60);
    const long = { personId: d.cal.id, startsAt: `${day} 10:00:00`, endsAt: `${day} 14:00:00` };
    expect(await overHourLimit([long])).toEqual([]);
    expect((await overHourLimit([long, { ...long, startsAt: `${day} 15:00:00`, endsAt: `${day} 18:00:00` }]))[0]).toMatch(
      /Cal Tester \(7 of 6 hrs\)/,
    );
  });

  it("stops a bulk edit that puts someone over their limit", async () => {
    await d.db.update(d.s.people).set({ weeklyHourLimit: 4 }).where(eq(d.s.people.id, d.ann.id));
    const g = await game("Long Game", 70, "10:00", "16:00");
    await signInAs(d.admin.id);
    const { getEvent } = await import("@/lib/data");
    const shiftId = (await getEvent(g.id))!.shifts[0].id;
    const r = await actions.bulkEditShifts({ shiftIds: [shiftId], person: d.ann.id });
    expect(r.error).toMatch(/over their weekly hour limit/);
  });
});

describe("Past Shifts", () => {
  it("only lists a shift once it is clocked out and approved", async () => {
    const { recentShiftsFor } = await import("@/lib/data");
    const [event] = await d.db
      .insert(d.s.events)
      .values({ title: "Done Game", callTime: "2026-01-02 16:00:00", startsAt: "2026-01-02 17:00:00", endsAt: "2026-01-02 19:00:00" })
      .returning();
    const [shift] = await d.db
      .insert(d.s.shifts)
      .values({
        eventId: event.id,
        positionId: d.camera.id,
        personId: d.cal.id,
        status: "confirmed",
        startsAt: "2026-01-02 16:00:00",
        endsAt: "2026-01-02 19:00:00",
        publishedAt: "2025-12-20 10:00:00",
      })
      .returning();
    const now = "2026-01-03 09:00:00";
    expect((await recentShiftsFor(d.cal.id, now, 8, "approved")).some((s) => s.id === shift.id)).toBe(false);
    expect((await recentShiftsFor(d.cal.id, now, 8, "waiting")).some((s) => s.id === shift.id)).toBe(true);
    const [punch] = await d.db
      .insert(d.s.timePunches)
      .values({ personId: d.cal.id, shiftId: shift.id, clockIn: "2026-01-02 16:00:00", clockOut: null })
      .returning();
    expect((await recentShiftsFor(d.cal.id, now, 8, "approved")).some((s) => s.id === shift.id)).toBe(false);
    // Clocked in but not out: still waiting on the clock-out.
    const open = (await recentShiftsFor(d.cal.id, now, 8, "waiting")).find((s) => s.id === shift.id)!;
    expect([open.clockedIn, open.clockedOut]).toEqual([true, false]);
    await d.db.update(d.s.timePunches).set({ clockOut: "2026-01-02 19:00:00" }).where(eq(d.s.timePunches.id, punch.id));
    // Clocked out: it says Waiting for Approval (Dec 7 list, Jake).
    const out = (await recentShiftsFor(d.cal.id, now, 8, "waiting")).find((s) => s.id === shift.id)!;
    expect(out.clockedOut).toBe(true);
    expect((await recentShiftsFor(d.cal.id, now, 8, "approved")).some((s) => s.id === shift.id)).toBe(false);
    await d.db.update(d.s.timePunches).set({ approvedAt: "2026-01-03 08:00:00" }).where(eq(d.s.timePunches.id, punch.id));
    expect((await recentShiftsFor(d.cal.id, now, 8, "approved")).some((s) => s.id === shift.id)).toBe(true);
    expect((await recentShiftsFor(d.cal.id, now, 8, "waiting")).some((s) => s.id === shift.id)).toBe(false);
  });
});

describe("cancelling a pending leave request", () => {
  it("lets the employee take back their own, and no one else's", async () => {
    await signInAs(d.ben.id);
    const asked = await actions.requestLeave(null, form({ token: d.ben.scheduleToken!, startDay: "2030-05-01", endDay: "2030-05-02" }));
    expect(asked).not.toHaveProperty("error");
    const [row] = await d.db.select().from(d.s.leaveRequests).where(eq(d.s.leaveRequests.personId, d.ben.id));
    await signInAs(d.ann.id);
    expect(await actions.cancelLeave(row.id)).toHaveProperty("error");
    await signInAs(d.ben.id);
    expect(await actions.cancelLeave(row.id)).toHaveProperty("ok");
    const [after] = await d.db
      .select()
      .from(d.s.leaveRequests)
      .where(and(eq(d.s.leaveRequests.id, row.id)));
    expect(after.status).toBe("cancelled");
  });
});

describe("Accessibility Settings", () => {
  it("saves each person's own choices and ignores anything else", async () => {
    const { parseAccess, DEFAULT_ACCESS } = await import("@/lib/accessibility");
    expect(parseAccess(null)).toEqual(DEFAULT_ACCESS);
    expect(parseAccess("not json")).toEqual(DEFAULT_ACCESS);
    expect(parseAccess(JSON.stringify({ textSize: "huge", timers: "calm", highContrast: "yes" }))).toMatchObject({
      textSize: "normal",
      timers: "calm",
      highContrast: false,
    });
    await signInAs(null);
    expect(await actions.saveAccessibility(DEFAULT_ACCESS)).toHaveProperty("error");
    await signInAs(d.ann.id);
    const mine = { textSize: "larger", highContrast: true, theme: "dark", reducedMotion: true, timers: "off" };
    expect(await actions.saveAccessibility(mine)).toHaveProperty("ok");
    expect(await actions.saveAccessibility({ ...mine, textSize: "enormous" })).toHaveProperty("error");
    const [ann] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.ann.id));
    const [ben] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.ben.id));
    expect(parseAccess(ann.a11yPrefs)).toEqual(mine);
    expect(ben.a11yPrefs).toBeNull();
  });
});

describe("timer formats", () => {
  it("writes every timer the same way", async () => {
    const { clockText, countdownText, hoursMinutesText } = await import("@/lib/duration");
    const { opensInText } = await import("@/lib/opens-in");
    expect(clockText(3725)).toBe("1:02");
    expect(countdownText(3725)).toBe("1:02");
    expect(opensInText(3725)).toBe("1:02");
    expect(countdownText(100_000)).toBe("1d 3h 46m");
    expect(hoursMinutesText(75)).toBe("1:15");
  });
});

describe("worked minutes", () => {
  it("add up the rounded rows, so a total equals what is listed", async () => {
    const { workedMinutes } = await import("@/lib/clock");
    const base = { breakSeconds: 0, breakStartedAt: null, clockInOffset: null, clockOutOffset: null };
    const a = { ...base, clockIn: "2026-01-02 16:00:00", clockOut: "2026-01-02 16:20:20" };
    const b = { ...base, clockIn: "2026-01-02 17:00:00", clockOut: "2026-01-02 17:20:20" };
    expect(workedMinutes(a, a.clockOut)).toBe(20);
    expect(workedMinutes(a, a.clockOut) + workedMinutes(b, b.clockOut)).toBe(40);
  });
});
