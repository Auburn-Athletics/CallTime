import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { form, redirectOf, seedDepartment, signInAs, adminActions } from "./harness";

// Matchup Preview (Jake, 2026-10-26): ESPN and NCAA.com answers stand in for the real sites.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let time: typeof import("@/lib/time");
let day: string;
let shiftId: number;
const asked: string[] = [];

const team = (id: string, location: string) => ({
  id,
  location,
  shortDisplayName: location,
  displayName: `${location} Tigers`,
  logos: [{ href: `logo-${id}` }],
});
const game = (id: string, date: string, a: [string, string, number?], b: [string, string, number?], done = true) => ({
  id,
  date,
  competitions: [
    {
      status: { type: { completed: done } },
      competitors: [a, b].map(([tid, where, score], i) => ({
        id: tid,
        homeAway: where,
        team: team(tid, tid === "2" ? "Auburn" : tid === "333" ? "Alabama" : `Team ${tid}`),
        ...(done ? { score: { value: score, displayValue: String(score) }, winner: score! > ([a, b][1 - i][2] ?? 0) } : {}),
      })),
    },
  ],
});

function feeds(url: string): unknown {
  if (url.includes("/teams?limit")) return { sports: [{ leagues: [{ teams: [{ team: team("2", "Auburn") }, { team: team("333", "Alabama") }] }] }] };
  const past = (n: number) => `${time.addDays(day, -n)}T23:00Z`;
  const upcoming = game("900", `${day}T23:00Z`, ["2", "home"], ["333", "away"], false);
  if (url.includes("/teams/2/schedule"))
    return {
      events: [
        game("1", past(9), ["2", "home", 1], ["50", "away", 3]),
        game("2", past(6), ["2", "away", 3], ["51", "home", 0]),
        game("3", past(3), ["2", "home", 3], ["52", "away", 2]),
        upcoming,
      ],
    };
  if (url.includes("/teams/333/schedule"))
    return { events: [game("4", past(4), ["333", "home", 3], ["53", "away", 1]), game("5", past(2), ["333", "away", 0], ["54", "home", 3])] };
  if (url.includes("/summary?event=900"))
    return {
      header: {
        competitions: [
          {
            competitors: [
              {
                id: "2",
                record: [
                  { type: "total", summary: "2-1" },
                  { type: "vsconf", summary: "0-0" },
                ],
              },
              {
                id: "333",
                rank: 7,
                record: [
                  { type: "total", summary: "1-1" },
                  { type: "vsconf", summary: "1-0" },
                ],
              },
            ],
          },
        ],
      },
      leaders: [
        { team: { id: "2" }, leaders: [{ displayName: "Kills", leaders: [{ displayValue: "4.2 K/S", athlete: { shortName: "A. Hitter" } }] }] },
      ],
    };
  if (url.includes("/rankings/volleyball-women"))
    return {
      pages: 1,
      data: [
        { Rank: "14", School: "Auburn", Record: "2-1" },
        { Rank: "3", School: "Alabama", Record: "25-4" },
      ],
    };
  return null;
}

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  time = await import("@/lib/time");
  day = time.addDays(time.today(), 3);
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = String(input);
    asked.push(url);
    const body = feeds(url);
    return new Response(JSON.stringify(body), { status: body ? 200 : 404 });
  });
  await signInAs(d.admin.id);
  const to = await redirectOf(
    actions.createEvent(
      form({
        title: "Volleyball vs. Alabama",
        sport: "Volleyball",
        showTypeId: d.show.id,
        day,
        start: "18:00",
        end: "21:00",
        [`pos-${d.camera.id}`]: "on",
      }),
    ),
  );
  const eventId = Number(to.split("/").pop()!.split("?")[0]);
  await actions.saveCrew(null, form({ eventId, positionId: d.camera.id, personIds: [d.ann.id], intent: "publish" }));
  const [s] = (await (await import("@/lib/data")).getEvent(eventId))!.shifts.filter((x) => x.personId === d.ann.id);
  shiftId = s.id;
});
afterAll(() => vi.unstubAllGlobals());

describe("matchup preview", () => {
  it("knows a game's sport from its Sport, title or show type, and skips trainings", async () => {
    const { sportOf } = await import("@/lib/matchup-sports");
    expect(sportOf({ title: "Hoops vs. Bama", sport: null })?.key).toBe("mbb");
    expect(sportOf({ title: "WBB vs. LSU", sport: null })?.key).toBe("wbb");
    expect(sportOf({ title: "Auburn vs. Georgia", sport: null, showTypeName: "Football videoboard" })?.key).toBe("football");
    expect(sportOf({ title: "Women's Soccer vs. UF", sport: null })?.key).toBe("wsoc");
    expect(sportOf({ title: "Camera training", sport: "Football", showTypeName: "Training" })).toBeUndefined();
    expect(sportOf({ title: "Hall of Fame banquet", sport: "" })).toBeUndefined();
  });

  it("shows both teams for the employee on the shift", async () => {
    await signInAs(d.ann.id);
    const { matchup, error } = await actions.matchupPreview(shiftId);
    expect(error).toBeUndefined();
    expect(matchup).toMatchObject({ sport: "Volleyball" });
    expect(matchup!.us).toMatchObject({
      name: "Auburn Tigers",
      home: true,
      record: "2-1",
      confRecord: null, // 0-0 isn't shown
      rank: null,
      rating: { label: "RPI", rank: 14 },
      streak: "Won 2",
      lastGame: { result: "W", score: "3–2", atVs: "vs" },
      leaders: [{ category: "Kills", name: "A. Hitter", value: "4.2 K/S" }],
    });
    expect(matchup!.them).toMatchObject({
      record: "1-1",
      confRecord: "1-0",
      rank: 7,
      rating: null, // NCAA.com's 25-4 is last season's
      streak: "Lost 1",
      lastGame: { result: "L", score: "3–0", atVs: "at" },
    });
    expect(asked.every((u) => !u.includes("@"))).toBe(true);
  });

  it("is only for someone on the shift, and can be turned off", async () => {
    await signInAs(d.ben.id);
    expect((await actions.matchupPreview(shiftId)).error).toBe("That shift isn't on your schedule anymore.");
    await signInAs(d.admin.id);
    const admin = await adminActions();
    await admin.saveFeature(form({ feature: "matchup", on: "0" }));
    const { forgetTimePrefs } = await import("@/db");
    forgetTimePrefs();
    await signInAs(d.ann.id);
    expect((await actions.matchupPreview(shiftId)).error).toBe("Matchup Preview is turned off.");
  });
});
