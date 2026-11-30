import { beforeAll, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Check Schedule starts from today through the last unpublished shift (fresh-eyes review, 2026-11-26).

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

it("runs from today through the last unpublished shift, and leaves out show types a scheduler doesn't run", async () => {
  await signInAs(d.admin.id);
  const make = (title: string, day: string, showTypeId = d.show.id) =>
    redirectOf(
      actions.createEvent(form({ title, showTypeId, day, start: "17:00", end: "20:00", [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: 1 })),
    );
  const near = time.addDays(time.today(), 3);
  const far = time.addDays(time.today(), 40);
  await make("Near Game", near);
  await make("Far Game", far);
  // Past and beyond 180 days don't count.
  await make("Old Game", time.addDays(time.today(), -5));
  await make("Next Year", time.addDays(time.today(), 200));
  expect(await tools.unpublishedRange()).toEqual({ from: time.today(), to: far });

  // A scheduler with no show types has nothing of theirs to check.
  await signInAs(d.sched.id);
  expect(await tools.unpublishedRange()).toBeNull();
  await d.db.insert(d.s.schedulerShowTypes).values({ personId: d.sched.id, showTypeId: d.show.id });
  await signInAs(d.sched.id);
  expect((await tools.unpublishedRange())?.to).toBe(far);

  await signInAs(d.ben.id);
  await expect(tools.unpublishedRange()).rejects.toThrow();
});
