import { beforeAll, describe, expect, it } from "vitest";
import { cleanShowLevels, defaultShowLevels, levelChange, pickedLevel, takenAway } from "@/lib/show-levels";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Show Levels (Jake, 2026-11-26): "Level 1: takes away Director, Producer, AD, Stage Manager and AP positions.
// Level 2: takes away just the Director and Stage Manager position. Level 3: takes away just the Stage Manager position."

describe("Jake's starting levels", () => {
  const shows = [
    { id: 1, name: "Linear Broadcast" },
    { id: 2, name: "Digital Broadcast" },
  ];
  const positions = [
    { id: 10, name: "Director" },
    { id: 11, name: "Producer" },
    { id: 12, name: "Assistant Director" },
    { id: 13, name: "Stage Manager" },
    { id: 14, name: "AP" },
    { id: 15, name: "Camera" },
  ];
  const map = defaultShowLevels(shows, positions);

  it("gives linear show types three levels by position name, starting at Level 3", () => {
    expect(map).toEqual({ 1: { levels: [[10, 11, 12, 13, 14], [10, 13], [13]], defaultLevel: 3 } });
    expect([...takenAway(map, 1, 2)]).toEqual([10, 13]);
    expect(takenAway(map, 2, 1).size).toBe(0);
    expect(takenAway(map, 1, null).size).toBe(0);
  });

  it("only accepts levels the show type has", () => {
    expect(pickedLevel(map, 1, "1")).toBe(1);
    expect(pickedLevel(map, 1, "4")).toBeNull();
    expect(pickedLevel(map, 1, "")).toBeNull();
    expect(pickedLevel(map, 2, "1")).toBeNull();
  });

  it("reads saved levels defensively", () => {
    expect(cleanShowLevels({ 5: { levels: [[1, "2", -3, 1.5]], defaultLevel: 9 }, x: {}, 6: { levels: [] } })).toEqual({
      5: { levels: [[1, 2]], defaultLevel: 1 },
      6: { levels: [], defaultLevel: 0 },
    });
    expect(cleanShowLevels("nope")).toEqual({});
  });
});

describe("changing a game's level", () => {
  const shift = (id: number, positionId: number, personId: number | null = null) => ({
    id,
    positionId,
    positionName: `P${positionId}`,
    personId,
    personName: personId ? `Person ${personId}` : null,
  });
  const usual = [
    { positionId: 10, count: 1 },
    { positionId: 11, count: 1 },
    { positionId: 13, count: 1 },
    { positionId: 15, count: 3 },
  ];

  it("takes away open spots and puts back positions the old level took away", () => {
    const shifts = [shift(1, 11), shift(2, 13), shift(3, 15, 7)];
    expect(levelChange(shifts, usual, new Set([10, 13]), new Set([11]))).toEqual({
      remove: [1],
      add: [{ positionId: 10, count: 1 }],
      blocked: [],
    });
  });

  it("refuses when someone is on a spot that would come off", () => {
    const shifts = [shift(1, 10, 4), shift(2, 13)];
    expect(levelChange(shifts, usual, new Set(), new Set([10, 13]))).toEqual({
      remove: [],
      add: [],
      blocked: [{ personName: "Person 4", positionName: "P10" }],
    });
  });
});

describe("Show Levels on games", () => {
  let d: Awaited<ReturnType<typeof seedDepartment>>;
  let linear: { id: number };
  const pos: Record<string, { id: number }> = {};
  beforeAll(async () => {
    d = await seedDepartment();
    [linear] = await d.db.insert(d.s.showTypes).values({ name: "Linear Broadcast", color: "blue" }).returning();
    pos.Director = d.director;
    for (const name of ["Producer", "AD", "Stage Manager", "AP"]) [pos[name]] = await d.db.insert(d.s.positions).values({ name }).returning();
    pos.Camera = d.camera;
    await d.db
      .insert(d.s.showTypePositions)
      .values(Object.entries(pos).map(([name, p]) => ({ showTypeId: linear.id, positionId: p.id, count: name === "Camera" ? 2 : 1 })));
  });

  const newGame = async (fields: Record<string, string | number>, away: string[] = []) => {
    const { createEvent } = await import("@/app/actions");
    const all: Record<string, string | number> = {
      title: `Linear ${Math.random()}`,
      showTypeId: linear.id,
      day: "2026-12-12",
      start: "13:00",
      onAir: "18:00",
      end: "21:00",
      callRules: "0",
      ...fields,
    };
    // What New Game sends: the level's positions start unchecked.
    for (const [name, p] of Object.entries(pos))
      if (!away.includes(name)) {
        all[`pos-${p.id}`] = "on";
        all[`count-${p.id}`] = name === "Camera" ? 2 : 1;
      }
    const to = await redirectOf(createEvent(form(all)));
    const { getEvent } = await import("@/lib/data");
    return (await getEvent(Number(to.split("/").pop()!.split("?")[0])))!;
  };
  const names = (g: { shifts: { positionName: string }[] }) => [...new Set(g.shifts.map((s) => s.positionName))].sort();

  it("New Game saves the level, and New Game's levels start linear show types at Level 3", async () => {
    await signInAs(d.admin.id);
    const { newGameShowLevels } = await import("@/app/actions");
    const levels = await newGameShowLevels();
    expect(levels[linear.id].defaultLevel).toBe(3);
    expect(levels[d.show.id]).toBeUndefined();
    expect([...takenAway(levels, linear.id, 1)].sort()).toEqual(["Director", "Producer", "AD", "Stage Manager", "AP"].map((n) => pos[n].id).sort());
    const game = await newGame({ level: 2 }, ["Director", "Stage Manager"]);
    expect(game.showLevel).toBe(2);
    expect(names(game)).toEqual(["AD", "AP", "Camera", "Producer"]);
    // A level the show type doesn't have isn't saved.
    expect((await newGame({ level: 7 })).showLevel).toBeNull();
  });

  it("changing the level takes positions off and puts them back, but never takes someone off a game", async () => {
    const { setShowLevel } = await import("@/app/actions");
    const { getEvent } = await import("@/lib/data");
    const { eq } = await import("drizzle-orm");
    const game = await newGame({ level: 2 }, ["Director", "Stage Manager"]);

    expect(await setShowLevel(game.id, 1)).toEqual({ ok: "Now Level 1." });
    let after = (await getEvent(game.id))!;
    expect(after.showLevel).toBe(1);
    expect(names(after)).toEqual(["Camera"]);

    expect(await setShowLevel(game.id, 3)).toEqual({ ok: "Now Level 3." });
    after = (await getEvent(game.id))!;
    expect(names(after)).toEqual(["AD", "AP", "Camera", "Director", "Producer"]);
    expect(after.shifts.filter((s) => s.positionName === "Camera")).toHaveLength(2);

    // Someone on the Director spot: Level 2 would take it away, so nothing changes until they're unassigned.
    const director = after.shifts.find((s) => s.positionId === pos.Director.id)!;
    await d.db.update(d.s.shifts).set({ personId: d.ann.id, status: "confirmed" }).where(eq(d.s.shifts.id, director.id));
    const refused = await setShowLevel(game.id, 2);
    expect(refused.error).toMatch(/Unassign Ann Tester \(Director\) first/);
    after = (await getEvent(game.id))!;
    expect(after.showLevel).toBe(3);
    expect(after.shifts.find((s) => s.id === director.id)?.personId).toBe(d.ann.id);

    expect(await setShowLevel(game.id, 9)).toMatchObject({ error: expect.stringMatching(/Pick one/) });
  });

  it("only schedulers who add these games can change the level", async () => {
    const { setShowLevel } = await import("@/app/actions");
    const game = await newGame({ level: 3 }, ["Stage Manager"]);
    await signInAs(d.ann.id);
    await expect(setShowLevel(game.id, 1)).rejects.toThrow();
    await signInAs(d.admin.id);
  });

  it("imported linear games start at the starting level, without its positions", async () => {
    const { importGames } = await import("@/app/schedule/import/actions");
    const { eq } = await import("drizzle-orm");
    const csv = ["Date,Opponent,Show Type,Crew call,Kickoff,End time", "12/19/2026,Linear Import Game,Linear Broadcast,1:00 PM,6:00 PM,9:00 PM"].join(
      "\n",
    );
    const f = new FormData();
    f.set("file", new File([csv], "games.csv", { type: "text/csv" }));
    f.set("confirm", "1");
    expect(await importGames(null, f)).toMatchObject({ adding: 1, done: true });
    const [imported] = await d.db.select().from(d.s.events).where(eq(d.s.events.callTime, "2026-12-19 13:00:00"));
    expect(imported.showLevel).toBe(3);
    const spots = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.eventId, imported.id));
    expect(spots.some((s) => s.positionId === pos["Stage Manager"].id)).toBe(false);
    expect(spots.some((s) => s.positionId === pos.Director.id)).toBe(true);
  });

  it("Import Schedule reads a Show Level column (Jake, 2026-11-26)", async () => {
    const { importGames } = await import("@/app/schedule/import/actions");
    const { eq } = await import("drizzle-orm");
    const csv = [
      "Date,Game,Show Type,Show Level,Call Time,On Air,End",
      "12/20/2026,Linear Level One,Linear Broadcast,Level 1,1:00 PM,6:00 PM,9:00 PM",
      "12/21/2026,Linear Level Five,Linear Broadcast,Level 5,1:00 PM,6:00 PM,9:00 PM",
    ].join("\n");
    const f = new FormData();
    f.set("file", new File([csv], "games.csv", { type: "text/csv" }));
    f.set("confirm", "1");
    const result = await importGames(null, f);
    expect(result).toMatchObject({ adding: 1, done: true });
    expect(result!.problems.map((p) => p.message)).toEqual(["Linear Broadcast only has Level 1 to Level 3."]);
    const [imported] = await d.db.select().from(d.s.events).where(eq(d.s.events.title, "Linear Level One"));
    expect(imported.showLevel).toBe(1);
    const spots = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.eventId, imported.id));
    expect(spots.some((s) => s.positionId === pos.Director.id)).toBe(false);
  });

  it("administrators set which positions each level takes away on Staff › Show Types", async () => {
    const { saveShowLevels } = await import("@/app/staff/show-types/level-actions");
    const { showLevels } = await import("@/lib/data");
    const fields = { showTypeId: linear.id, count: 2, defaultLevel: 2, [`take-1-${pos.Camera.id}`]: "on", [`take-2-${pos.AP.id}`]: "on" };
    await signInAs(d.sched.id);
    await expect(saveShowLevels(null, form(fields))).rejects.toThrow();
    await signInAs(d.admin.id);
    expect(await saveShowLevels(null, form({ ...fields, defaultLevel: 5 }))).toMatchObject({ error: expect.stringMatching(/start at/) });
    expect(await saveShowLevels(null, form(fields))).toEqual({ ok: "Saved." });
    expect((await showLevels())[linear.id]).toEqual({ levels: [[pos.Camera.id], [pos.AP.id]], defaultLevel: 2 });
    expect(await saveShowLevels(null, form({ showTypeId: linear.id, off: "1" }))).toEqual({ ok: "Show Levels are off." });
    expect(takenAway(await showLevels(), linear.id, 1).size).toBe(0);
    const { newGameShowLevels } = await import("@/app/actions");
    expect(pickedLevel(await newGameShowLevels(), linear.id, 1)).toBeNull();
  });
});
