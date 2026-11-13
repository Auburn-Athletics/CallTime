import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { form, seedDepartment, signInAs } from "./harness";

// Late arrivals and no-shows (Jake, 2026-11-13): an administrator marks a started shift a no-show or excused;
// the mark leaves the shift out of pay, shows on Reports › Attendance, and goes away when the shift changes hands.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let data: typeof import("@/lib/data");
let time: typeof import("@/lib/time");

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  data = await import("@/lib/data");
  time = await import("@/lib/time");
});

async function startedShift(personId: number, minutesAgo = 60) {
  const now = time.nowLocal();
  const start = time.addMinutes(now, -minutesAgo);
  const [event] = await d.db
    .insert(d.s.events)
    .values({ title: "Soccer vs. Tech", showTypeId: d.show.id, callTime: start, startsAt: start, endsAt: time.addMinutes(now, 120) })
    .returning();
  const [shift] = await d.db
    .insert(d.s.shifts)
    .values({ eventId: event.id, positionId: d.camera.id, personId, status: "confirmed", startsAt: start, endsAt: event.endsAt, publishedAt: start })
    .returning();
  return shift;
}

describe("attendance", () => {
  it("marks a no-show, leaves it out of pay and lists it", async () => {
    const shift = await startedShift(d.ann.id);
    const day = time.today();
    const before = await data.scheduledHours(day, time.addDays(day, 1));
    expect(before.some((r) => r.shiftId === shift.id)).toBe(true);

    await signInAs(d.admin.id);
    await actions.markAttendance(form({ shiftId: shift.id, kind: "no_show", note: "No call" }));
    const after = await data.scheduledHours(day, time.addDays(day, 1));
    expect(after.some((r) => r.shiftId === shift.id)).toBe(false);

    const rows = await data.attendanceByPerson(day, time.addDays(day, 1));
    const ann = rows.find((r) => r.personId === d.ann.id)!;
    expect(ann.noShow).toBe(1);
    expect(ann.items[0].note).toBe("No call");

    await actions.markAttendance(form({ shiftId: shift.id, kind: "clear" }));
    expect((await data.scheduledHours(day, time.addDays(day, 1))).some((r) => r.shiftId === shift.id)).toBe(true);
  });

  it("counts a late clock-in", async () => {
    const shift = await startedShift(d.cal.id, 30);
    await d.db.insert(d.s.timePunches).values({ personId: d.cal.id, shiftId: shift.id, clockIn: time.addMinutes(shift.startsAt, 20) });
    const day = time.today();
    const items = await data.attendanceItems(day, time.addDays(day, 1), d.cal.id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "late", minutes: 20 });
  });

  it("only lets the Time Clock permission mark, only once the shift started, and clears on a new person", async () => {
    const shift = await startedShift(d.ben.id);
    await signInAs(d.ben.id);
    await expect(actions.markAttendance(form({ shiftId: shift.id, kind: "no_show" }))).rejects.toThrow();

    await signInAs(d.admin.id);
    const future = await startedShift(d.ben.id, -120);
    await actions.markAttendance(form({ shiftId: future.id, kind: "no_show" }));
    const [f] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.id, future.id));
    expect(f.attendance).toBeNull();

    await actions.markAttendance(form({ shiftId: shift.id, kind: "excused" }));
    await d.db.update(d.s.shifts).set({ personId: d.cal.id }).where(eq(d.s.shifts.id, shift.id));
    const [moved] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.id, shift.id));
    expect(moved.attendance).toBeNull();
  });
});
