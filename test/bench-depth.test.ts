import { beforeAll, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Bench Depth (Dec 27 list, Jake): trained people per position, free counts for the next games, thin spots, cross-train ideas.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let bench: typeof import("@/lib/bench-depth");
let time: typeof import("@/lib/time");

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  bench = await import("@/lib/bench-depth");
  time = await import("@/lib/time");
});

it("counts trained and free people, flags thin positions and suggests cross-training", async () => {
  await signInAs(d.admin.id);
  const day = time.addDays(time.today(), 5);
  const id = Number(
    (
      await redirectOf(
        actions.createEvent(
          form({ title: "Bench Game", showTypeId: d.show.id, day, start: "17:00", end: "20:00", [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: 2 }),
        ),
      )
    ).match(/\d+/)?.[0],
  );
  // Cal is off that day; Director has no one trained, and Ann+Ben+Cal run camera so they are the cross-train pool.
  await d.db.insert(d.s.unavailability).values({ personId: d.cal.id, day });

  const report = await bench.benchDepth(time.today());
  expect(report.games.map((g) => g.id)).toContain(id);
  const i = report.games.findIndex((g) => g.id === id);

  const camera = report.rows.find((r) => r.positionId === d.camera.id)!;
  expect(camera.trained.map((p) => p.name).sort()).toEqual(["Ann Tester", "Ben Tester", "Cal Tester"]);
  expect(camera.free[i]).toBe(2); // Cal is off
  expect(camera.thin).toBe(true); // 3 < THIN_BELOW

  // Director isn't on this game, so no free count; nobody is trained, and the camera operators could cross-train.
  const director = report.rows.find((r) => r.positionId === d.director.id)!;
  expect(director.trained).toEqual([]);
  expect(director.free[i]).toBeNull();
  expect(director.suggestions.map((p) => p.name).sort()).toEqual(["Ann Tester", "Ben Tester", "Cal Tester"]);

  // Office Hours isn't used by a game show type, so it isn't listed; thinnest positions come first.
  expect(report.rows.some((r) => r.positionId === d.office.id)).toBe(false);
  expect(report.rows[0].positionId).toBe(d.director.id);
});

it("leaves out people who graduate before the games are over, and people already trained", () => {
  const person = (id: number, positionIds: number[], graduationDate: string | null = null) => ({ id, name: `P${id}`, positionIds, graduationDate });
  const roster = [person(1, [1]), person(2, [2]), person(3, [2], "2027-05-01"), person(4, [9])];
  const out = bench.crossTrainFor(1, new Set([2]), roster, "2027-03-10");
  expect(out.map((p) => p.id)).toEqual([2, 3]);
  // Graduating in the month of the last game or earlier is left out.
  expect(bench.crossTrainFor(1, new Set([2]), roster, "2027-05-20").map((p) => p.id)).toEqual([2]);
});
