import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Select Crew says why a qualified person isn't on the list (starting prompt, Dec 23): "Unavailable" or "Already booked",
// and never the reason behind time off, because schedulers must not see leave requests (Jake, 2026-11-27).

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let picker: typeof import("@/app/schedule/picker-actions");
let time: typeof import("@/lib/time");

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  picker = await import("@/app/schedule/picker-actions");
  time = await import("@/lib/time");
});

const game = async (title: string, day: string) =>
  Number(
    (
      await redirectOf(
        actions.createEvent(
          form({ title, showTypeId: d.show.id, day, start: "17:00", end: "20:00", [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: 2 }),
        ),
      )
    ).match(/\d+/)?.[0],
  );

it("lists qualified people who can't be picked, with a neutral reason", async () => {
  await signInAs(d.admin.id);
  const day = time.addDays(time.today(), 12);
  const first = await game("First Game", day);
  const second = await game("Second Game", day);

  // Ben is booked on the first game; Cal is on approved leave that day.
  const [spot] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.eventId, first));
  await d.db.update(d.s.shifts).set({ personId: d.ben.id, status: "confirmed" }).where(eq(d.s.shifts.id, spot.id));
  await d.db.insert(d.s.unavailability).values({ personId: d.cal.id, day });
  await d.db
    .insert(d.s.leaveRequests)
    .values({ personId: d.cal.id, startDay: day, endDay: day, status: "approved", notes: "Family trip", createdAt: `${day} 08:00:00` });

  const data = await picker.loadCrewPicker(second, d.camera.id);
  expect(data).not.toBeNull();
  expect(data!.eligible.map((p) => p.id)).toEqual([d.ann.id]);
  expect(data!.leftOut.map((p) => [p.id, p.reason])).toEqual(
    expect.arrayContaining([
      [d.ben.id, "Already booked"],
      [d.cal.id, "Unavailable"],
    ]),
  );
  // Nobody who isn't qualified, and nothing about leave, shows up.
  expect(data!.leftOut.every((p) => ["Unavailable", "Already booked"].includes(p.reason))).toBe(true);
  expect(data!.leftOut.some((p) => [d.admin.id, d.sched.id].includes(p.id))).toBe(false);
  expect(JSON.stringify(data!.leftOut)).not.toMatch(/leave|trip|family/i);
});
