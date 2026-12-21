import { beforeAll, describe, expect, it } from "vitest";
import { asc, eq, inArray } from "drizzle-orm";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Add Game saves everything in a few statements (Dec 21 2026, Jake: saving an added game was slow). These check the
// batched save still makes the same games, shifts and crew links as one-at-a-time did.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let time: typeof import("@/lib/time");
let vb: { id: number };

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  time = await import("@/lib/time");
  [vb] = await d.db.insert(d.s.showTypes).values({ name: "Videoboard", color: "emerald" }).returning();
  await d.db.insert(d.s.showTypePositions).values({ showTypeId: vb.id, positionId: d.director.id, count: 1 });
  await signInAs(d.admin.id);
});

const picks = () => ({ [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: 2, [`pos-${d.director.id}`]: "on", [`count-${d.director.id}`]: 1 });

describe("Add Game batched save", () => {
  it("repeats a training on the picked weekdays with every shift on the right game", async () => {
    const day = time.addDays(time.today(), 20);
    const to = await redirectOf(
      actions.createEvent(
        form({
          title: "Weekly Training",
          showTypeId: d.show.id,
          day,
          start: "16:00",
          end: "18:00",
          repeatDays: [0, 1, 2, 3, 4, 5, 6],
          untilDay: time.addDays(day, 6),
          ...picks(),
        }),
      ),
    );
    const games = await d.db.select().from(d.s.events).where(eq(d.s.events.title, "Weekly Training")).orderBy(asc(d.s.events.id));
    expect(games).toHaveLength(7);
    // The page opens on the first day's game.
    expect(to).toBe(`/events/${games[0].id}?saved=draft`);
    expect(games.map((g) => g.callTime.slice(0, 10))).toEqual(Array.from({ length: 7 }, (_, n) => time.addDays(day, n)));
    for (const g of games) {
      const rows = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.eventId, g.id));
      expect(rows.map((r) => r.positionId).sort()).toEqual([d.camera.id, d.camera.id, d.director.id].sort());
      expect(rows.every((r) => r.startsAt.slice(0, 10) === g.callTime.slice(0, 10))).toBe(true);
    }
    expect(games.every((g) => g.groupId === null)).toBe(true);
  });

  it("links a second crew to the first crew's game", async () => {
    const day = time.addDays(time.today(), 30);
    await redirectOf(
      actions.createEvent(
        form({
          title: "Two Crews",
          showTypeId: d.show.id,
          showTypeId2: vb.id,
          day,
          start: "16:00",
          end: "20:00",
          ...picks(),
          [`pos2-${d.director.id}`]: "on",
          [`count2-${d.director.id}`]: 1,
        }),
      ),
    );
    const games = await d.db.select().from(d.s.events).where(eq(d.s.events.title, "Two Crews")).orderBy(asc(d.s.events.id));
    expect(games.map((g) => g.showTypeId)).toEqual([d.show.id, vb.id]);
    expect(games.every((g) => g.groupId === games[0].id)).toBe(true);
    const second = await d.db
      .select()
      .from(d.s.shifts)
      .where(inArray(d.s.shifts.eventId, [games[1].id]));
    expect(second.map((s) => s.positionId)).toEqual([d.director.id]);
  });

  it("turns away a game from someone who isn't a scheduler, saving nothing", async () => {
    await signInAs(d.ann.id);
    const day = time.addDays(time.today(), 40);
    await expect(
      actions.createEvent(form({ title: "Nope", showTypeId: d.show.id, day, start: "16:00", end: "18:00", ...picks() })),
    ).rejects.toThrow();
    await signInAs(d.admin.id);
    expect(await d.db.select().from(d.s.events).where(eq(d.s.events.title, "Nope"))).toHaveLength(0);
  });
});
