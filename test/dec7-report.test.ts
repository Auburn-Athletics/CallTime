import { beforeAll, describe, expect, it } from "vitest";
import { seedDepartment, signInAs } from "./harness";
import { comparePeriods } from "@/lib/pay-compare";
import { can } from "@/lib/permissions";

// The Dec 7 walkthrough report (Jake): Pay Period Compare, approving time sheets that match the schedule,
// and full-time staff seeing the requests in their areas.

const row = (personId: number, totalCents: number) => ({ personId, firstName: `P${personId}`, lastName: "Test", totalCents });

describe("pay period compare", () => {
  it("flags big swings, new and gone people, and leaves small changes alone", () => {
    const changes = comparePeriods(
      [row(1, 20000), row(2, 10500), row(3, 5000), row(4, 4000)],
      [row(1, 10000), row(2, 10000), row(4, 12000), row(5, 3000)],
      25,
    );
    const by = new Map(changes.map((c) => [c.personId, c]));
    expect(by.get(1)).toMatchObject({ diffCents: 10000, flag: "up" });
    // $5 more isn't a swing.
    expect(by.get(2)!.flag).toBeNull();
    expect(by.get(3)!.flag).toBe("new");
    expect(by.get(4)).toMatchObject({ diffCents: -8000, flag: "down" });
    expect(by.get(5)).toMatchObject({ nowCents: 0, flag: "gone" });
  });

  it("needs at least two units' worth to call it a swing", () => {
    // Doubling $20 to $40 is half again, but under 2 units ($50).
    expect(comparePeriods([row(1, 4000)], [row(1, 2000)], 25)[0].flag).toBeNull();
  });
});

describe("time sheets that match the schedule", () => {
  it("matches within 5 minutes at both ends, either way", async () => {
    const { matchesShift } = await import("@/lib/data/payroll-checks");
    const shift = { shiftStart: "2026-12-01 17:00:00", shiftEnd: "2026-12-01 20:00:00" };
    expect(matchesShift({ ...shift, clockIn: "2026-12-01 16:56:00", clockOut: "2026-12-01 20:04:00" })).toBe(true);
    expect(matchesShift({ ...shift, clockIn: "2026-12-01 17:05:00", clockOut: "2026-12-01 19:55:00" })).toBe(true);
    expect(matchesShift({ ...shift, clockIn: "2026-12-01 17:06:00", clockOut: "2026-12-01 20:00:00" })).toBe(false);
    expect(matchesShift({ ...shift, clockIn: "2026-12-01 17:00:00", clockOut: "2026-12-01 20:10:00" })).toBe(false);
    expect(matchesShift({ ...shift, clockIn: "2026-12-01 17:00:00", clockOut: null })).toBe(false);
    expect(matchesShift({ clockIn: "2026-12-01 17:00:00", clockOut: "2026-12-01 20:00:00", shiftStart: null, shiftEnd: null })).toBe(false);
  });
});

describe("full-time staff and requests", () => {
  it("full-time staff may decide shift requests; employees may not", () => {
    const powers = new Set<never>();
    expect(can({ role: "scheduler", powers }, "requests")).toBe(true);
    expect(can({ role: "employee", powers }, "requests")).toBe(false);
    // Only shift requests: leave and the Time Clock stay with administrators.
    expect(can({ role: "scheduler", powers }, "leave")).toBe(false);
    expect(can({ role: "scheduler", powers }, "timeClock")).toBe(false);
  });
});

describe("Your Trainings on a full-time staff Dashboard", () => {
  let d: Awaited<ReturnType<typeof seedDepartment>>;
  beforeAll(async () => {
    d = await seedDepartment();
  });

  it("lists the trainings they oversee with unpublished counts, and nothing for anyone else", async () => {
    // The components use the automatic JSX runtime in the app; this test renders one directly.
    (globalThis as unknown as { React: unknown }).React = await import("react");
    const time = await import("@/lib/time");
    const { MyTrainings } = await import("@/components/my-trainings");
    const { viewer } = await import("@/lib/permissions");
    const [training] = await d.db.insert(d.s.showTypes).values({ name: "Camera Training", color: "amber", isTraining: true }).returning();
    await d.db.insert(d.s.schedulerShowTypes).values({ personId: d.sched.id, showTypeId: training.id });
    const day = time.today();
    const start = `${time.addDays(day, 2)} 10:00:00`;
    const [event] = await d.db
      .insert(d.s.events)
      .values({ title: "Camera Basics", showTypeId: training.id, callTime: start, startsAt: start, endsAt: `${time.addDays(day, 2)} 12:00:00` })
      .returning();
    await d.db
      .insert(d.s.shifts)
      .values({ eventId: event.id, positionId: d.camera.id, personId: d.ann.id, status: "offered", startsAt: start, endsAt: event.endsAt });
    await signInAs(d.sched.id);
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup((await MyTrainings({ viewer: (await viewer())!, day }))!);
    expect(html).toContain("Camera Basics");
    expect(html).toContain("unpublished");
    await signInAs(d.admin.id);
    expect(await MyTrainings({ viewer: (await viewer())!, day })).toBeNull();
  });
});

describe("Coverage Outlook email", () => {
  it("lists empty spots with free counts, and only a full-time staff member's own areas", async () => {
    const { buildOutlookEmail } = await import("@/lib/coverage-outlook");
    const games = [
      {
        id: 1,
        title: "Soccer vs. Tech",
        day: "2026-12-08",
        callTime: "2026-12-08 17:00:00",
        showTypeId: 10,
        positions: [
          { positionId: 1, name: "Camera", open: 2, free: 1 },
          { positionId: 2, name: "Replay", open: 1, free: 4 },
        ],
      },
      {
        id: 2,
        title: "Camera Training",
        day: "2026-12-09",
        callTime: "2026-12-09 10:00:00",
        showTypeId: 20,
        positions: [{ positionId: 1, name: "Camera", open: 1, free: 3 }],
      },
    ];
    const all = buildOutlookEmail(games, "2026-12-07");
    expect(all.spots).toBe(4);
    expect(all.text).toContain("Camera: 2 empty, 1 free (short)");
    const mine = buildOutlookEmail(games, "2026-12-07", { showTypeIds: [20], positionIds: [2] });
    expect(mine.spots).toBe(2);
    expect(mine.text).toContain("Replay: 1 empty");
    expect(mine.text).not.toContain("Camera: 2 empty");
    expect(buildOutlookEmail(games, "2026-12-07", { showTypeIds: [], positionIds: [] }).spots).toBe(0);
  });
});
