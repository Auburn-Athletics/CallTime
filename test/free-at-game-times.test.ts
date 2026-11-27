import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Availability's team view shows who is free at each game's call time (fresh-eyes review, Jake 2026-11-26).

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let week: typeof import("@/app/availability/week-data");
let time: typeof import("@/lib/time");

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  week = await import("@/app/availability/week-data");
  time = await import("@/lib/time");
});

it("counts the qualified people free at call time next to each position's empty spots", async () => {
  await signInAs(d.admin.id);
  const day = time.addDays(time.today(), 10);
  const days = Array.from({ length: 7 }, (_, i) => time.addDays(time.weekStart(day), i));
  const id = Number(
    (
      await redirectOf(
        actions.createEvent(
          form({
            title: "Cover Game",
            showTypeId: d.show.id,
            day,
            start: "17:00",
            end: "20:00",
            [`pos-${d.camera.id}`]: "on",
            [`count-${d.camera.id}`]: 2,
          }),
        ),
      )
    ).match(/\d+/)?.[0],
  );
  const camera = async (only?: number[]) => {
    const games = await week.gameCoverWeek(days, days[0], only);
    return games.find((g) => g.id === id)!.positions.find((p) => p.positionId === d.camera.id)!;
  };
  // Ann, Ben and Cal all run camera.
  expect(await camera()).toMatchObject({ open: 2, free: 3 });

  // Cal has the day off; Ann takes one of the spots.
  await d.db.insert(d.s.unavailability).values({ personId: d.cal.id, day });
  const [spot] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.eventId, id));
  await d.db.update(d.s.shifts).set({ personId: d.ann.id }).where(eq(d.s.shifts.id, spot.id));
  expect(await camera()).toMatchObject({ open: 1, free: 1 });

  // Only the employees picked on Availability count.
  expect(await camera([d.cal.id])).toMatchObject({ open: 1, free: 0 });

  // Games before today are left out.
  expect(await week.gameCoverWeek(days, time.addDays(days[6], 1))).toEqual([]);
});
