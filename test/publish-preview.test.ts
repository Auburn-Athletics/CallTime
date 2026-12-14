import { beforeAll, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Publish preview (Dec 14 walkthrough, idea 7): the dialog lists who hears what before anything is published.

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

it("tells the scheduler who is added, who is changed, and carries names only", async () => {
  await signInAs(d.admin.id);
  const day = time.addDays(time.today(), 20);
  const id = Number(
    (
      await redirectOf(
        actions.createEvent(
          form({
            title: "Preview Game",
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
  await actions.saveCrew(null, form({ eventId: id, positionId: d.camera.id, personIds: [d.ann.id, d.ben.id] }));

  const first = await tools.publishPreview({ from: day, to: time.addDays(day, 1) });
  const item = first.items.find((i) => i.title === "Preview Game")!;
  expect(item.notices.map((n) => n.personId).sort()).toEqual([d.ann.id, d.ben.id].sort());
  expect(item.notices.every((n) => n.added === 1 && n.changed === 0)).toBe(true);
  expect(first.names[d.ann.id]).toBe(d.ann.name);
  // Names only: nothing else about a person rides along.
  expect(Object.values(first.names).every((v) => typeof v === "string")).toBe(true);
  expect(JSON.stringify(first)).not.toMatch(/@/);

  // After it is published once, a shift that goes unpublished again is a Changed one for that person.
  await tools.publishSchedule({ from: day, to: time.addDays(day, 1), notify: false });
  const [shift] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.personId, d.ann.id));
  await d.db.update(d.s.shifts).set({ publishedAt: null }).where(eq(d.s.shifts.id, shift.id));
  const again = await tools.publishPreview({ from: day, to: time.addDays(day, 1) });
  const notice = again.items.flatMap((i) => i.notices).find((n) => n.personId === d.ann.id)!;
  expect(notice).toMatchObject({ added: 0, changed: 1 });
});
