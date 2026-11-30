import { beforeAll, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Schedulers publish their trainings and Office Hours, not games (Jake, 2026-10-21).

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

it("lets a scheduler publish a training but not a game", async () => {
  const [training] = await d.db.insert(d.s.showTypes).values({ name: "Camera Training", color: "teal", isTraining: true }).returning();
  await d.db.insert(d.s.showTypePositions).values({ showTypeId: training.id, positionId: d.camera.id, count: 2 });
  await d.db.insert(d.s.personPositionShowTypes).values({ personId: d.ann.id, positionId: d.camera.id, showTypeId: training.id });
  // Sam schedules both the games and the trainings.
  await d.db.insert(d.s.schedulerShowTypes).values([
    { personId: d.sched.id, showTypeId: d.show.id },
    { personId: d.sched.id, showTypeId: training.id },
  ]);

  await signInAs(d.admin.id);
  const day = time.addDays(time.today(), 14);
  const make = async (title: string, showTypeId: number, start: string, end: string) =>
    Number(
      (await redirectOf(actions.createEvent(form({ title, showTypeId, day, start, end, [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: 1 }))))
        .split("/")
        .pop()!
        .split("?")[0],
    );
  const game = await make("Big Game", d.show.id, "17:00", "20:00");
  const session = await make("Camera Training", training.id, "09:00", "11:00");

  await signInAs(d.sched.id);
  const onGame = await actions.saveCrew(null, form({ eventId: game, positionId: d.camera.id, personIds: [d.ben.id], intent: "publish" }));
  expect(onGame?.error).toMatch(/Only administrators can publish games/);
  await actions.saveCrew(null, form({ eventId: game, positionId: d.camera.id, personIds: [d.ben.id] }));
  const onTraining = await actions.saveCrew(null, form({ eventId: session, positionId: d.camera.id, personIds: [d.ann.id], intent: "publish" }));
  expect(onTraining?.ok).toMatch(/^Published/);

  // The Publish dialog only covers what they may publish.
  await actions.saveCrew(null, form({ eventId: session, positionId: d.camera.id, personIds: [] }));
  expect(await tools.publishPreview({ from: day, to: time.addDays(day, 1) })).toMatchObject({ shifts: 1, limited: true });
  expect((await tools.publishSchedule({ from: day, to: time.addDays(day, 1) })).shifts).toBe(1);
  const { getEvent } = await import("@/lib/data");
  expect((await getEvent(game))!.shifts.every((s) => !s.publishedAt)).toBe(true);
  expect((await getEvent(session))!.shifts.every((s) => s.publishedAt)).toBe(true);

  // An employee can't publish anything.
  await signInAs(d.ben.id);
  await expect(tools.publishSchedule({ from: day, to: time.addDays(day, 1) })).rejects.toThrow();
  await signInAs(d.admin.id);
  expect((await tools.publishSchedule({ from: day, to: time.addDays(day, 1) })).shifts).toBe(1);

  // Schedulers publish only the trainings they oversee (Nov 27 list, Jake): even if the setting names a game's show
  // type, a scheduler can't publish the game. Then with nothing allowed, not even the training.
  const admin = await import("@/app/admin/actions");
  await admin.saveSchedulerPublish(null, form({ showTypeIds: [d.show.id, training.id], hourlyOnly: "on" }));
  await signInAs(d.sched.id);
  expect((await actions.saveCrew(null, form({ eventId: game, positionId: d.camera.id, personIds: [d.ben.id], intent: "publish" })))?.error).toMatch(
    /Only administrators/,
  );
  await signInAs(d.admin.id);
  await admin.saveSchedulerPublish(null, form({}));
  await signInAs(d.sched.id);
  expect(
    (await actions.saveCrew(null, form({ eventId: session, positionId: d.camera.id, personIds: [d.ann.id], intent: "publish" })))?.error,
  ).toMatch(/Only administrators/);
});
