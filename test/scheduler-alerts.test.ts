import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs, adminActions, type AdminActions } from "./harness";

// Scheduler Alerts (Jake, 2026-10-21): schedulers an administrator picks hear about releases and
// pickup requests in what they schedule.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let admin: AdminActions;

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  admin = await adminActions();
});

async function alertsFor(personId: number) {
  const { desc, eq } = await import("drizzle-orm");
  return (await d.db.select().from(d.s.notifications).where(eq(d.s.notifications.personId, personId)).orderBy(desc(d.s.notifications.id))).map(
    (n) => n.message,
  );
}

let games = 0;
async function publishedShift(title: string) {
  games++;
  const time = await import("@/lib/time");
  await signInAs(d.admin.id);
  const to = await redirectOf(
    actions.createEvent(
      form({
        title,
        showTypeId: d.show.id,
        day: time.addDays(time.today(), 8 + games),
        start: "17:00",
        end: "20:00",
        [`pos-${d.camera.id}`]: "on",
        [`count-${d.camera.id}`]: 1,
      }),
    ),
  );
  const eventId = Number(to.split("/").pop()!.split("?")[0]);
  await actions.saveCrew(null, form({ eventId, positionId: d.camera.id, personIds: [d.ann.id], intent: "publish" }));
  const { getEvent } = await import("@/lib/data");
  return (await getEvent(eventId))!.shifts[0].id;
}

describe("scheduler alerts", () => {
  it("are set by administrators only", async () => {
    await signInAs(d.sched.id);
    await expect(admin.saveSchedulerAlert(d.sched.id, true)).rejects.toThrow();
    await signInAs(d.admin.id);
    // Only schedulers can be picked.
    expect((await admin.saveSchedulerAlert(d.ann.id, true)).ids).toEqual([]);
  });

  it("go to a picked scheduler who schedules the position, and not once turned off", async () => {
    await d.db.insert(d.s.schedulerPositions).values({ personId: d.sched.id, positionId: d.camera.id });
    const first = await publishedShift("Alert Game");
    await signInAs(d.ann.id);
    await actions.releaseShift(null, form({ shiftId: first, note: "Midterm", sendTo: [d.ben.id] }));
    expect((await alertsFor(d.sched.id)).some((m) => m.includes("released a shift"))).toBe(false);

    await signInAs(d.admin.id);
    expect((await admin.saveSchedulerAlert("all", true)).ids).toEqual([d.sched.id]);
    const second = await publishedShift("Alert Game 2");
    await signInAs(d.ann.id);
    await actions.releaseShift(null, form({ shiftId: second, note: "Midterm", sendTo: [d.ben.id] }));
    expect((await alertsFor(d.sched.id))[0]).toMatch(/^Ann Tester released a shift/);
    await signInAs(d.ben.id);
    expect((await actions.pickUpShift(null, form({ released: "1", shiftId: second })))?.ok).toBeTruthy();
    expect((await alertsFor(d.sched.id))[0]).toMatch(/^Ben Tester asked to pick up/);

    await signInAs(d.admin.id);
    expect((await admin.saveSchedulerAlert(d.sched.id, false)).ids).toEqual([]);
    const third = await publishedShift("Alert Game 3");
    await signInAs(d.ann.id);
    const before = (await alertsFor(d.sched.id)).length;
    await actions.releaseShift(null, form({ shiftId: third, note: "Midterm", sendTo: [d.ben.id] }));
    expect((await alertsFor(d.sched.id)).length).toBe(before);
  });

  it("skip schedulers who don't schedule that position or show type", async () => {
    const { eq } = await import("drizzle-orm");
    await d.db.delete(d.s.schedulerPositions).where(eq(d.s.schedulerPositions.personId, d.sched.id));
    await signInAs(d.admin.id);
    await admin.saveSchedulerAlert(d.sched.id, true);
    const shift = await publishedShift("Alert Game 4");
    await signInAs(d.ann.id);
    const before = (await alertsFor(d.sched.id)).length;
    await actions.releaseShift(null, form({ shiftId: shift, note: "Midterm", sendTo: [d.ben.id] }));
    expect((await alertsFor(d.sched.id)).length).toBe(before);
  });
});

describe("Auto Clock-Out switch", () => {
  it("stops the backup clock-out when it's off", async () => {
    const { DEFAULT_FEATURES, setFeatures } = await import("@/lib/features");
    const { sendBackupClockOuts } = await import("@/lib/reminders");
    const time = await import("@/lib/time");
    const shiftId = await publishedShift("Clock Game");
    const { eq } = await import("drizzle-orm");
    const [s] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.id, shiftId));
    await d.db.insert(d.s.timePunches).values({ personId: d.ann.id, shiftId, clockIn: s.startsAt, source: "self" });
    const later = time.addMinutes(s.endsAt, 120);
    setFeatures({ ...DEFAULT_FEATURES, autoClockOut: false });
    expect(await sendBackupClockOuts(later)).toBe(0);
    setFeatures(DEFAULT_FEATURES);
    expect(await sendBackupClockOuts(later)).toBe(1);
    expect(await actions.reportLocation(0, 0, 10)).toBeNull();
  });
});
