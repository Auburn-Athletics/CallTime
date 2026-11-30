import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";
import { hintKey, hintsFrom, lastGameFor } from "@/lib/new-game-hints";

// New Game asks for sport, venue and network, and starts from the last game's times (fresh-eyes review, 2026-11-26).

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let data: typeof import("@/lib/data");
let time: typeof import("@/lib/time");

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  data = await import("@/lib/data");
  time = await import("@/lib/time");
  await signInAs(d.admin.id);
});

describe("new game hints", () => {
  const row = (showTypeId: number, sport: string | null, day: string, call: string, air: string, end: string, venue = "", outlet = "") => ({
    showTypeId,
    sport,
    venue,
    outlet,
    callTime: `${day} ${call}:00`,
    startsAt: `${day} ${air}:00`,
    endsAt: `${day} ${end}:00`,
  });

  it("takes the newest game per sport and show type, and remembers each sport's venue", () => {
    const h = hintsFrom([
      row(1, "Football", "2026-11-21", "08:00", "11:00", "15:00", "Stadium", "SEC Network"),
      row(1, "Volleyball", "2026-11-20", "17:00", "18:00", "21:00", "Arena"),
      row(1, "Football", "2026-11-14", "13:00", "16:00", "20:00", "Old Field"),
      row(2, null, "2026-11-10", "09:00", "09:00", "12:00"),
    ]);
    expect(h.last[hintKey(1, "football")]).toMatchObject({ start: "08:00", onAir: "11:00", end: "15:00", day: "2026-11-21" });
    expect(h.last[hintKey(1)].start).toBe("08:00");
    expect(h.last[hintKey(2)].onAir).toBe("");
    expect(h.venueBySport).toEqual({ football: "Stadium", volleyball: "Arena" });
    expect(h.venues).toEqual(["Arena", "Old Field", "Stadium"]);
    expect(h.outlets).toEqual(["SEC Network"]);
    expect(h.sports).toEqual(["Football", "Volleyball"]);
    expect(lastGameFor(h, 1, "Volleyball")?.start).toBe("17:00");
    // A sport with no games yet falls back to the show type's newest.
    expect(lastGameFor(h, 1, "Soccer")?.start).toBe("08:00");
    expect(lastGameFor(h, 3, "Soccer")).toBeNull();
  });
});

describe("new game", () => {
  it("saves the sport, venue and network typed on the form", async () => {
    const day = time.addDays(time.today(), 9);
    const to = await redirectOf(
      actions.createEvent(
        form({
          title: "Soccer vs. Lakeview",
          showTypeId: d.show.id,
          day,
          start: "16:00",
          onAir: "18:00",
          end: "20:00",
          sport: "Soccer",
          venue: "North Field",
          outlet: "ESPN+",
          [`pos-${d.camera.id}`]: "on",
          [`count-${d.camera.id}`]: 1,
        }),
      ),
    );
    const game = (await data.getEvent(Number(to.split("/").pop()!.split("?")[0])))!;
    expect(game).toMatchObject({ sport: "Soccer", venue: "North Field", outlet: "ESPN+" });
    const hints = await actions.newGameHints();
    expect(hints.venueBySport.soccer).toBe("North Field");
    // The call time saved (the Call Time Rules may move it earlier), the game time and the end.
    expect(lastGameFor(hints, d.show.id, "soccer")).toMatchObject({ start: game.callTime.slice(11, 16), onAir: "18:00", end: "20:00" });
  });

  it("is for schedulers only", async () => {
    await signInAs(d.ben.id);
    await expect(actions.newGameHints()).rejects.toThrow();
    await signInAs(d.admin.id);
  });
});
