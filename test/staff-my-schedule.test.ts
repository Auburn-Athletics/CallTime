import { beforeAll, describe, expect, it } from "vitest";
import { seedDepartment } from "./harness";

// Jake, 2026-11-26: schedulers and administrators on shifts get My Schedule (with Release and Swap) like crew.
let d: Awaited<ReturnType<typeof seedDepartment>>;

beforeAll(async () => {
  d = await seedDepartment();
});

describe("hasUpcomingShifts", () => {
  it("is true only for a published shift from today on", async () => {
    const { hasUpcomingShifts } = await import("@/lib/data");
    const [game] = await d.db
      .insert(d.s.events)
      .values({ title: "Hockey", callTime: "2027-02-01 16:00:00", startsAt: "2027-02-01 18:00:00", endsAt: "2027-02-01 21:00:00" })
      .returning();
    expect(await hasUpcomingShifts(d.sched.id, "2027-01-01")).toBe(false);
    const [shift] = await d.db
      .insert(d.s.shifts)
      .values({
        eventId: game.id,
        positionId: d.director.id,
        personId: d.sched.id,
        status: "confirmed",
        startsAt: "2027-02-01 16:00:00",
        endsAt: "2027-02-01 21:00:00",
      })
      .returning();
    expect(await hasUpcomingShifts(d.sched.id, "2027-01-01")).toBe(false);
    const { eq } = await import("drizzle-orm");
    await d.db.update(d.s.shifts).set({ publishedAt: "2027-01-01 09:00:00" }).where(eq(d.s.shifts.id, shift.id));
    expect(await hasUpcomingShifts(d.sched.id, "2027-01-01")).toBe(true);
    expect(await hasUpcomingShifts(d.sched.id, "2027-02-02")).toBe(false);
  });
});
