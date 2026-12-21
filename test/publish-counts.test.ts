import { beforeAll, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";
import { publishTotals } from "@/lib/publish-totals";

// Publish numbers agree everywhere (Dec 20 list, Jake): badge, Check Schedule, Publish dialog and the publish action.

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

it("counts people once whether they have a shift, an open spot, or both", () => {
  const t = publishTotals([
    { shiftIds: [1, 2], personIds: [10], openSpots: 1, openIds: [10, 11] },
    { shiftIds: [3], personIds: [12], openSpots: 0, openIds: [] },
  ]);
  expect(t).toEqual({ shifts: 3, people: 2, openSpots: 1, openPeople: 2, notified: 3 });
});

it("badge, Check Schedule, preview and publish give the same shift count", async () => {
  await signInAs(d.admin.id);
  const day = time.addDays(time.today(), 12);
  const id = Number(
    (
      await redirectOf(
        actions.createEvent(
          form({
            title: "Count Game",
            showTypeId: d.show.id,
            day,
            start: "17:00",
            end: "20:00",
            [`pos-${d.camera.id}`]: "on",
            [`count-${d.camera.id}`]: 3,
          }),
        ),
      )
    )
      .split("/")
      .pop()!
      .split("?")[0],
  );
  await actions.saveCrew(null, form({ eventId: id, positionId: d.camera.id, personIds: [d.ann.id] }));

  const range = (await tools.unpublishedRange())!;
  const badge = await tools.unpublishedAheadCount();
  const check = await tools.scheduleCheck({ from: range.from, to: time.addDays(range.to, 1) });
  const preview = await tools.publishPreview({ from: range.from, to: time.addDays(range.to, 1) });
  expect(badge).toBe(preview.shifts);
  expect(check.unpublished).toBe(preview.shifts);
  expect(preview.totals.shifts).toBe(preview.shifts);

  const done = await tools.publishSchedule({ from: range.from, to: time.addDays(range.to, 1), notify: false });
  expect(done.shifts).toBe(preview.shifts);
  expect(await tools.unpublishedAheadCount()).toBe(0);
});

it("the notified number promised is the number the publish action reports", async () => {
  await signInAs(d.admin.id);
  const day = time.addDays(time.today(), 15);
  const id = Number(
    (
      await redirectOf(
        actions.createEvent(
          form({
            title: "Notify Game",
            showTypeId: d.show.id,
            day,
            start: "17:00",
            end: "20:00",
            [`pos-${d.camera.id}`]: "on",
            [`count-${d.camera.id}`]: 2,
          }),
        ),
      )
    )
      .split("/")
      .pop()!
      .split("?")[0],
  );
  await actions.saveCrew(null, form({ eventId: id, positionId: d.camera.id, personIds: [d.ann.id] }));
  const preview = await tools.publishPreview({ from: day, to: time.addDays(day, 1) });
  const done = await tools.publishSchedule({ from: day, to: time.addDays(day, 1), notify: true });
  expect(done.notified).toBe(preview.totals.notified);
  expect(done.people).toBe(preview.totals.people);
});
