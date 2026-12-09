import { beforeAll, describe, expect, it } from "vitest";
import { cleanShowFormats, defaultShowFormats, formatCrewLabel, formatsFor, pickedFormat } from "@/lib/show-formats";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Show Formats (Jake, 2026-11-26): "I need an option for digital baseball and softball games to select a PCR-C show.
// This would then only select a Director, 2 cameras, EIC and Bug Op for positions."

describe("Jake's starting PCR-C format", () => {
  const shows = [
    { id: 1, name: "Digital Broadcast" },
    { id: 2, name: "Linear Broadcast" },
  ];
  const positions = [
    { id: 10, name: "Director" },
    { id: 11, name: "Camera" },
    { id: 12, name: "Engineer in Charge" },
    { id: 13, name: "Bug" },
    { id: 14, name: "Producer" },
  ];
  const map = defaultShowFormats(shows, positions);

  it("gives digital show types PCR-C for Baseball and Softball: Director, 2 Cameras, EIC and Bug Op, by position name", () => {
    expect(map).toEqual({
      1: [
        {
          name: "PCR-C",
          sports: ["Baseball", "Softball"],
          positions: [
            { positionId: 10, count: 1 },
            { positionId: 11, count: 2 },
            { positionId: 12, count: 1 },
            { positionId: 13, count: 1 },
          ],
        },
      ],
    });
    const nameOf = (id: number) => positions.find((p) => p.id === id)?.name;
    expect(formatCrewLabel(map[1][0], nameOf)).toBe("Director, Camera ×2, Engineer in Charge, Bug");
  });

  it("prefers a position named EIC or Bug Op over the other names they go by", () => {
    const more = [...positions, { id: 20, name: "EIC" }, { id: 21, name: "Bug Op" }, { id: 22, name: "Engineer 1" }];
    expect(defaultShowFormats(shows, more)[1][0].positions.map((p) => p.positionId)).toEqual([10, 11, 20, 21]);
  });

  it("is offered only on baseball and softball when the show type has sports", () => {
    expect(formatsFor(map, 1, "Baseball", true)).toHaveLength(1);
    expect(formatsFor(map, 1, "softball", true)).toHaveLength(1);
    expect(formatsFor(map, 1, "Volleyball", true)).toHaveLength(0);
    expect(formatsFor(map, 1, null, true)).toHaveLength(0);
    // No sports on the show type: nothing to check, so the scheduler picks.
    expect(formatsFor(map, 1, null, false)).toHaveLength(1);
    expect(formatsFor(map, 2, "Baseball", true)).toHaveLength(0);
  });

  it("only accepts a format the crew can use", () => {
    expect(pickedFormat(map, 1, "Baseball", true, "pcr-c")?.name).toBe("PCR-C");
    expect(pickedFormat(map, 1, "Volleyball", true, "PCR-C")).toBeNull();
    expect(pickedFormat(map, 1, "Baseball", true, "")).toBeNull();
    expect(pickedFormat(map, 1, "Baseball", true, "Something else")).toBeNull();
  });

  it("reads saved formats defensively", () => {
    expect(
      cleanShowFormats({
        5: [
          {
            name: " Small ",
            sports: ["Baseball", "", 3],
            positions: [{ positionId: 1, count: 99 }, { positionId: "2" }, { positionId: 1 }, { positionId: -1 }],
          },
          { name: "small", positions: [{ positionId: 3, count: 1 }] },
          { name: "Empty", positions: [] },
        ],
        6: [],
        x: [],
        7: "nope",
      }),
    ).toEqual({
      5: [
        {
          name: "Small",
          sports: ["Baseball"],
          positions: [
            { positionId: 1, count: 30 },
            { positionId: 2, count: 1 },
          ],
        },
      ],
      6: [],
    });
    expect(cleanShowFormats(null)).toEqual({});
  });
});

describe("PCR-C games", () => {
  let d: Awaited<ReturnType<typeof seedDepartment>>;
  const pos: Record<string, { id: number }> = {};
  beforeAll(async () => {
    d = await seedDepartment();
    pos.Director = d.director;
    pos.Camera = d.camera;
    for (const name of ["EIC", "Bug Op", "Producer", "Replay"]) [pos[name]] = await d.db.insert(d.s.positions).values({ name }).returning();
    await d.db
      .insert(d.s.showTypePositions)
      .values(["EIC", "Bug Op", "Producer", "Replay"].map((n) => ({ showTypeId: d.show.id, positionId: pos[n].id, count: 1 })));
    for (const name of ["Baseball", "Softball", "Volleyball"]) {
      const [sport] = await d.db.insert(d.s.showTypeSports).values({ showTypeId: d.show.id, name }).returning();
      await d.db
        .insert(d.s.showTypeSportPositions)
        .values(Object.entries(pos).map(([n, p]) => ({ sportId: sport.id, positionId: p.id, count: n === "Camera" ? 4 : 1 })));
    }
  });

  const newGame = async (fields: Record<string, string | number>, crew: Record<string, number>) => {
    const { createEvent } = await import("@/app/actions");
    const all: Record<string, string | number> = {
      title: `Digital ${Math.random()}`,
      showTypeId: d.show.id,
      day: "2027-03-12",
      start: "16:00",
      onAir: "18:00",
      end: "21:00",
      callRules: "0",
      ...fields,
    };
    // What New Game sends: just the checked positions.
    for (const [name, count] of Object.entries(crew)) {
      all[`pos-${pos[name].id}`] = "on";
      all[`count-${pos[name].id}`] = count;
    }
    const to = await redirectOf(createEvent(form(all)));
    const { getEvent } = await import("@/lib/data");
    return (await getEvent(Number(to.split("/").pop()!.split("?")[0])))!;
  };
  const crewOf = (g: { shifts: { positionName: string }[] }) =>
    g.shifts.reduce<Record<string, number>>((m, s) => ({ ...m, [s.positionName]: (m[s.positionName] ?? 0) + 1 }), {});
  const pcrc = { Director: 1, Camera: 2, EIC: 1, "Bug Op": 1 };

  it("New Game offers PCR-C on digital baseball and softball, and saves it on the game", async () => {
    await signInAs(d.admin.id);
    const { newGameShowFormats } = await import("@/app/actions");
    const formats = await newGameShowFormats();
    expect(formats[d.show.id]).toEqual([
      {
        name: "PCR-C",
        sports: ["Baseball", "Softball"],
        positions: [
          { positionId: pos.Director.id, count: 1 },
          { positionId: pos.Camera.id, count: 2 },
          { positionId: pos.EIC.id, count: 1 },
          { positionId: pos["Bug Op"].id, count: 1 },
        ],
      },
    ]);
    const game = await newGame({ sport: "Softball", format: "PCR-C" }, pcrc);
    expect(game.showFormat).toBe("PCR-C");
    expect(game.sport).toBe("Softball");
    expect(crewOf(game)).toEqual(pcrc);
  });

  it("doesn't save PCR-C on a sport it isn't set up for, or when the usual crew is picked", async () => {
    expect((await newGame({ sport: "Volleyball", format: "PCR-C" }, { Director: 1 })).showFormat).toBeNull();
    expect((await newGame({ sport: "Baseball", format: "" }, { Director: 1, Camera: 4 })).showFormat).toBeNull();
  });

  it("changing the show type clears the format", async () => {
    const game = await newGame({ sport: "Baseball", format: "PCR-C" }, pcrc);
    const { updateEvent } = await import("@/app/actions");
    const { eq } = await import("drizzle-orm");
    const [other] = await d.db.insert(d.s.showTypes).values({ name: "Videoboard", color: "green" }).returning();
    await redirectOf(
      updateEvent(
        form({
          id: game.id,
          title: game.title,
          showTypeId: other.id,
          callTime: "2027-03-12T16:00",
          startsAt: "2027-03-12T18:00",
          endsAt: "2027-03-12T21:00",
        }),
      ),
    );
    const [after] = await d.db.select().from(d.s.events).where(eq(d.s.events.id, game.id));
    expect(after.showTypeId).toBe(other.id);
    expect(after.showFormat).toBeNull();
  });

  it("Import Schedule reads a Show Format column (Jake, 2026-11-26)", async () => {
    const { importGames } = await import("@/app/schedule/import/actions");
    const { eq } = await import("drizzle-orm");
    const csv = [
      "Date,Game,Show Type,Sport,Show Level,Show Format,Call Time,On Air,End",
      `3/20/2027,Import PCR-C,${d.show.name},Baseball,,PCR-C,11:30 AM,1:00 PM,4:30 PM`,
      `3/21/2027,Import Usual,${d.show.name},Baseball,,Usual,11:30 AM,1:00 PM,4:30 PM`,
      `3/22/2027,Import Volleyball,${d.show.name},Volleyball,,PCR-C,11:30 AM,1:00 PM,4:30 PM`,
      `3/23/2027,Import Level,${d.show.name},Baseball,Level 2,,11:30 AM,1:00 PM,4:30 PM`,
    ].join("\n");
    const f = new FormData();
    f.set("file", new File([csv], "march.csv", { type: "text/csv" }));
    f.set("confirm", "1");
    const result = await importGames(null, f);
    expect(result).toMatchObject({ adding: 2, done: true });
    expect(result!.problems.map((p) => [p.name, p.message])).toEqual([
      ["Import Volleyball", `${d.show.name} has no show format "PCR-C" for Volleyball. Leave Show Format blank or Usual.`],
      ["Import Level", `${d.show.name} doesn't use Show Levels. Leave Show Level blank.`],
    ]);
    const { getEvent } = await import("@/lib/data");
    const [pcr] = await d.db.select().from(d.s.events).where(eq(d.s.events.title, "Baseball vs Import PCR-C"));
    expect(pcr.showFormat).toBe("PCR-C");
    expect(crewOf((await getEvent(pcr.id))!)).toEqual(pcrc);
    const [usual] = await d.db.select().from(d.s.events).where(eq(d.s.events.title, "Baseball vs Import Usual"));
    expect(usual.showFormat).toBeNull();
    expect(crewOf((await getEvent(usual.id))!).Camera).toBe(4);
  });

  it("administrators set formats on Staff › Show Types", async () => {
    const { saveShowFormats } = await import("@/app/staff/show-types/format-actions");
    const { showFormats } = await import("@/lib/data");
    const fields = {
      showTypeId: d.show.id,
      count: 1,
      "name-1": "PCR-C",
      "sport-1": "Baseball",
      [`pos-1-${pos.Director.id}`]: "on",
      [`num-1-${pos.Director.id}`]: 1,
      [`pos-1-${pos.Camera.id}`]: "on",
      [`num-1-${pos.Camera.id}`]: 3,
    };
    await signInAs(d.sched.id);
    await expect(saveShowFormats(null, form(fields))).rejects.toThrow();
    await signInAs(d.admin.id);
    expect(await saveShowFormats(null, form({ ...fields, "name-1": "" }))).toMatchObject({ error: expect.stringMatching(/name/) });
    expect(await saveShowFormats(null, form({ showTypeId: d.show.id, count: 1, "name-1": "Bare" }))).toMatchObject({
      error: expect.stringMatching(/at least one position/),
    });
    expect(await saveShowFormats(null, form(fields))).toEqual({ ok: "Saved." });
    expect((await showFormats())[d.show.id]).toEqual([
      {
        name: "PCR-C",
        sports: ["Baseball"],
        positions: [
          { positionId: pos.Camera.id, count: 3 },
          { positionId: pos.Director.id, count: 1 },
        ],
      },
    ]);
    // Softball no longer gets it.
    const { newGameShowFormats } = await import("@/app/actions");
    expect(formatsFor(await newGameShowFormats(), d.show.id, "Softball", true)).toHaveLength(0);
    expect(await saveShowFormats(null, form({ showTypeId: d.show.id, count: 0 }))).toEqual({ ok: "Show Formats are off." });
    expect((await showFormats())[d.show.id]).toEqual([]);
  });
});
