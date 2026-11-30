import { beforeAll, describe, expect, it } from "vitest";
import { defaultCallRules, parseTimes, ruleCallTime, type CallRule } from "@/lib/call-rules";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Call Time Rules (Jake, 2026-11-24): each crew member's call time comes from the game time.

const shows = [
  { id: 1, name: "Digital Broadcast" },
  { id: 2, name: "Linear Broadcast" },
  { id: 3, name: "Videoboard" },
  { id: 4, name: "Football Videoboard" },
  { id: 5, name: "Special Events" },
];
const positions = [
  { id: 10, name: "Camera" },
  { id: 11, name: "Stage Manager" },
  { id: 12, name: "TOC" },
  { id: 13, name: "Logger" },
  { id: 14, name: "DAK Op 1" },
  { id: 15, name: "DAK Op 2" },
  { id: 16, name: "Replay" },
  { id: 17, name: "Producer" },
];
const rules = defaultCallRules(shows, positions);
const call = (showTypeId: number, sport: string | null, positionId: number, startsAt = "2026-12-05 18:00:00") =>
  ruleCallTime(rules, { showTypeId, sport, startsAt }, positionId)?.slice(11, 16) ?? null;

describe("Jake's starting rules", () => {
  it("calls broadcast crews 3 hours (digital) and 5 hours (linear) before the game", () => {
    expect(call(1, null, 10)).toBe("15:00");
    expect(call(2, null, 17)).toBe("13:00");
  });

  it("always calls Stage Manager, TOC and Logger 2 hours before", () => {
    for (const p of [11, 12, 13]) {
      expect(call(1, null, p)).toBe("16:00");
      expect(call(2, null, p)).toBe("16:00");
    }
  });

  it("calls videoboard DAK operators 3 hours out, and the rest of the crew by sport", () => {
    expect(call(3, "Men's Basketball", 14)).toBe("15:00");
    expect(call(3, "Volleyball", 15)).toBe("15:00");
    expect(call(3, "Mens Basketball", 10)).toBe("15:30");
    expect(call(3, "Men's Basketball", 16)).toBe("16:00");
    expect(call(3, "Women's Basketball", 10)).toBe("16:00");
    expect(call(3, "Gymnastics", 16)).toBe("16:30");
    for (const sport of ["Equestrian", "Volleyball", "Baseball", "Softball", "Swimming and Diving"]) {
      expect(call(3, sport, 10)).toBe("16:00");
      expect(call(3, sport, 16)).toBe("16:00");
    }
    // A sport no rule names: only the DAK operators get a call from the rules.
    expect(call(3, "Soccer", 10)).toBeNull();
  });

  it("calls the whole football videoboard crew 6 hours out, 5 for 11:00 and 11:45 AM games", () => {
    expect(call(4, null, 10, "2026-09-05 18:30:00")).toBe("12:30");
    expect(call(4, null, 14, "2026-09-05 18:30:00")).toBe("12:30");
    expect(call(4, null, 10, "2026-09-05 11:00:00")).toBe("06:00");
    expect(call(4, null, 14, "2026-09-05 11:45:00")).toBe("06:45");
    expect(call(4, null, 10, "2026-09-05 14:30:00")).toBe("08:30");
  });

  it("leaves show types with no rule alone", () => {
    expect(call(5, null, 10)).toBeNull();
  });

  it("leaves out rules for show types and positions this department doesn't have", () => {
    const few = defaultCallRules([{ id: 1, name: "Digital Broadcast" }], [{ id: 10, name: "Camera" }]);
    expect(few).toEqual([{ showTypeIds: [1], sports: [], positionIds: [], gameTimes: [], minutes: 180 }]);
  });
});

describe("game times typed on the rules", () => {
  it("reads 12- and 24-hour times", () => {
    expect(parseTimes("11:00 AM, 11:45am, 1:30 pm, 13:30, 12 am")).toEqual(["11:00", "11:45", "13:30", "00:00"]);
    expect(parseTimes("")).toEqual([]);
    expect(parseTimes("noon")).toBeNull();
    expect(parseTimes("13:00 pm")).toBeNull();
  });
});

describe("new games and Admin settings", () => {
  let d: Awaited<ReturnType<typeof seedDepartment>>;
  beforeAll(async () => {
    d = await seedDepartment();
  });

  const newGame = async (fields: Record<string, string | number> = {}) => {
    const { createEvent } = await import("@/app/actions");
    const all: Record<string, string | number> = {
      title: `Game ${Math.random()}`,
      showTypeId: d.show.id,
      day: "2026-12-05",
      start: "17:00",
      onAir: "18:00",
      end: "21:00",
      [`pos-${d.camera.id}`]: "on",
      [`count-${d.camera.id}`]: 1,
      [`pos-${d.director.id}`]: "on",
      [`count-${d.director.id}`]: 1,
      ...fields,
    };
    // An empty value leaves the field out, like an unchecked box.
    const to = await redirectOf(createEvent(form(Object.fromEntries(Object.entries(all).filter(([, v]) => v !== "")))));
    const id = Number(to.split("/").pop()!.split("?")[0]);
    const { getEvent } = await import("@/lib/data");
    return (await getEvent(id))!;
  };

  it("gives a digital broadcast crew a 3-hour call from the game time", async () => {
    await signInAs(d.admin.id);
    const game = await newGame();
    expect(game.callTime).toBe("2026-12-05 15:00:00");
    expect(game.shifts.map((s) => s.startsAt)).toEqual(["2026-12-05 15:00:00", "2026-12-05 15:00:00"]);
  });

  it("uses the typed call time when the scheduler turns the rules off for the game", async () => {
    const game = await newGame({ callRules: "0" });
    expect(game.callTime).toBe("2026-12-05 17:00:00");
    expect(game.shifts.every((s) => s.startsAt === "2026-12-05 17:00:00")).toBe(true);
  });

  it("saves rules from Admin settings, for administrators only, and new games follow them", async () => {
    const { saveCallRules } = await import("@/app/admin/actions");
    const mine: CallRule[] = [
      { showTypeIds: [d.show.id], sports: [], positionIds: [], gameTimes: [], minutes: 120 },
      { showTypeIds: [], sports: [], positionIds: [d.director.id], gameTimes: [], minutes: 270 },
    ];
    await signInAs(d.sched.id);
    await expect(saveCallRules(null, form({ on: "on", rules: JSON.stringify(mine) }))).rejects.toThrow();
    await signInAs(d.admin.id);
    expect((await saveCallRules(null, form({ on: "on", rules: JSON.stringify([{ ...mine[0], minutes: 9000 }]) })))!.error).toMatch(/hours/);
    expect((await saveCallRules(null, form({ on: "on", rules: JSON.stringify(mine) })))!.ok).toBe("Saved.");

    const game = await newGame();
    const start = (positionId: number) => game.shifts.find((s) => s.positionId === positionId)!.startsAt;
    expect(start(d.camera.id)).toBe("2026-12-05 16:00:00");
    expect(start(d.director.id)).toBe("2026-12-05 13:30:00");
    expect(game.callTime).toBe("2026-12-05 13:30:00");
  });

  it("moves calls set by the rules when the game time moves, and keeps ones changed by hand", async () => {
    const { updateEvent } = await import("@/app/actions");
    const { eq } = await import("drizzle-orm");
    const game = await newGame();
    const camera = game.shifts.find((s) => s.positionId === d.camera.id)!;
    await d.db.update(d.s.shifts).set({ startsAt: "2026-12-05 15:15:00" }).where(eq(d.s.shifts.id, camera.id));
    await redirectOf(
      updateEvent(
        form({
          id: game.id,
          title: game.title,
          showTypeId: d.show.id,
          callTime: "2026-12-05T13:30",
          startsAt: "2026-12-05T19:00",
          endsAt: "2026-12-05T22:00",
        }),
      ),
    );
    const { getEvent } = await import("@/lib/data");
    const after = (await getEvent(game.id))!;
    expect(after.shifts.find((s) => s.positionId === d.director.id)!.startsAt).toBe("2026-12-05 14:30:00");
    expect(after.shifts.find((s) => s.id === camera.id)!.startsAt).toBe("2026-12-05 15:15:00");
    expect(after.callTime).toBe("2026-12-05 14:30:00");
  });

  it("gives a position added later its rule's call", async () => {
    const { addPositionShifts } = await import("@/app/actions");
    const game = await newGame({ [`pos-${d.director.id}`]: "", [`count-${d.director.id}`]: "" });
    expect(game.shifts.map((s) => s.positionId)).toEqual([d.camera.id]);
    await addPositionShifts(game.id, d.director.id, 1);
    const { getEvent } = await import("@/lib/data");
    const after = (await getEvent(game.id))!;
    expect(after.shifts.find((s) => s.positionId === d.director.id)!.startsAt).toBe("2026-12-05 13:30:00");
  });

  it("turns off, and goes back to the starting rules", async () => {
    const { saveCallRules } = await import("@/app/admin/actions");
    const { callRules } = await import("@/lib/data");
    await saveCallRules(null, form({ rules: "[]" }));
    expect((await callRules()).on).toBe(false);
    const game = await newGame();
    expect(game.shifts.every((s) => s.startsAt === "2026-12-05 17:00:00")).toBe(true);
    expect((await saveCallRules(null, form({ reset: "1" })))!.ok).toMatch(/starting/);
    expect(await callRules()).toMatchObject({ on: true, saved: false, rules: [{ showTypeIds: [d.show.id], minutes: 180 }] });
  });
});
