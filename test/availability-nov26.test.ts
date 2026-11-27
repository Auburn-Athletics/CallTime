import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// Availability changes from the fresh-eyes review (Jake, 2026-11-26): the due date and whether it's in,
// the person's own shifts on the week, and Copy This Week.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let time: typeof import("@/lib/time");

beforeAll(async () => {
  d = await seedDepartment();
  time = await import("@/lib/time");
});

describe("availability due on the page", () => {
  it("shows the next due date, and done once a one-off time is in that month", async () => {
    const { setSettings } = await import("@/lib/settings");
    const { availabilityDueFor } = await import("@/lib/availability-reminders");
    const day = time.today();
    const next = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const month = next.toISOString().slice(0, 7);
    const due = time.addDays(day, 5);
    await setSettings({ availabilityDueByMonth: JSON.stringify({ [month]: due }) });

    const before = await availabilityDueFor(d.ann, day);
    expect(before).toMatchObject({ month, due, done: false });
    // A repeating class doesn't count; a one-off time in the month does.
    await d.db.insert(d.s.availabilitySlots).values({ personId: d.ann.id, startDay: `${month}-03`, repeatDays: "1,3", createdAt: time.nowLocal() });
    expect((await availabilityDueFor(d.ann, day))?.done).toBe(false);
    await d.db.insert(d.s.availabilitySlots).values({ personId: d.ann.id, startDay: `${month}-10`, createdAt: time.nowLocal() });
    expect((await availabilityDueFor(d.ann, day))?.done).toBe(true);
  });

  it("isn't shown to administrators or full-time staff", async () => {
    const { availabilityDueFor } = await import("@/lib/availability-reminders");
    expect(await availabilityDueFor(d.admin, time.today())).toBeNull();
    expect(await availabilityDueFor({ ...d.ben, type: "full_time" }, time.today())).toBeNull();
  });
});

describe("Copy This Week", () => {
  const slotsOf = async (personId: number) =>
    (await d.db.select().from(d.s.availabilitySlots).where(eq(d.s.availabilitySlots.personId, personId))).map((s) => s.startDay).sort();

  it("adds this week's one-off times to each later week of the month, once", async () => {
    const { copyAvailabilityWeek } = await import("@/app/actions");
    await d.db.insert(d.s.availabilitySlots).values([
      { personId: d.ben.id, startDay: "2027-03-08", startTime: "09:00", endTime: "11:00", notes: "Lab", createdAt: time.nowLocal() },
      { personId: d.ben.id, startDay: "2027-03-10", repeatDays: "3", createdAt: time.nowLocal() },
      { personId: d.ben.id, startDay: "2027-03-12", notes: "Released shift: Camera", createdAt: time.nowLocal() },
    ]);
    await signInAs(d.ben.id);
    const fields = { token: d.ben.scheduleToken!, weekStart: "2027-03-07", through: "2027-03-31" };
    expect(await copyAvailabilityWeek(null, form(fields))).toEqual({ ok: expect.stringMatching(/^Copied 3 times through/) });
    expect(await slotsOf(d.ben.id)).toEqual(["2027-03-08", "2027-03-10", "2027-03-12", "2027-03-15", "2027-03-22", "2027-03-29"]);
    const copies = await d.db
      .select()
      .from(d.s.availabilitySlots)
      .where(and(eq(d.s.availabilitySlots.personId, d.ben.id), eq(d.s.availabilitySlots.startDay, "2027-03-22")));
    expect(copies[0]).toMatchObject({ startTime: "09:00", endTime: "11:00", notes: "Lab", repeatDays: "" });
    expect(await copyAvailabilityWeek(null, form(fields))).toEqual({ ok: "Those weeks already match." });
  });

  it("needs the person signed in, and a week with something in it", async () => {
    const { copyAvailabilityWeek } = await import("@/app/actions");
    await signInAs(d.cal.id);
    expect((await copyAvailabilityWeek(null, form({ token: d.ben.scheduleToken!, weekStart: "2027-03-07", through: "2027-03-31" })))?.error).toMatch(
      /Sign in/,
    );
    expect((await copyAvailabilityWeek(null, form({ token: d.cal.scheduleToken!, weekStart: "2027-03-07", through: "2027-03-31" })))?.error).toMatch(
      /no times to copy/,
    );
    expect(
      (await copyAvailabilityWeek(null, form({ token: d.cal.scheduleToken!, weekStart: "2027-03-07", through: "2027-06-30" })))?.error,
    ).toBeTruthy();
  });
});

describe("own shifts on the week", () => {
  it("shows the person's shifts, and only published ones on their own page", async () => {
    const { availabilityWeek } = await import("@/app/availability/week-data");
    const [game] = await d.db
      .insert(d.s.events)
      .values({ title: "Baseball vs. Tech", callTime: "2027-04-06 16:00:00", startsAt: "2027-04-06 18:00:00", endsAt: "2027-04-06 21:00:00" })
      .returning();
    await d.db.insert(d.s.shifts).values([
      {
        eventId: game.id,
        positionId: d.camera.id,
        personId: d.cal.id,
        status: "confirmed",
        startsAt: "2027-04-06 16:00:00",
        endsAt: "2027-04-06 21:00:00",
        publishedAt: time.nowLocal(),
      },
      {
        eventId: game.id,
        positionId: d.director.id,
        personId: d.cal.id,
        status: "confirmed",
        startsAt: "2027-04-07 16:00:00",
        endsAt: "2027-04-07 21:00:00",
      },
    ]);
    const all = await availabilityWeek(d.cal.id, "2027-04-06", time.today());
    expect(all.entries["2027-04-06"]).toEqual([expect.objectContaining({ kind: "shift", title: "Baseball vs. Tech" })]);
    expect(all.entries["2027-04-07"]).toHaveLength(1);
    const own = await availabilityWeek(d.cal.id, "2027-04-06", time.today(), { publishedOnly: true });
    expect(own.entries["2027-04-06"]).toHaveLength(1);
    expect(own.entries["2027-04-07"]).toHaveLength(0);
  });
});
