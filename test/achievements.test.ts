import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// Achievements (Jake, 2026-10-26): administrators make them; some unlock on their own, any can be given by hand.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/staff/achievements/actions");
let lib: typeof import("@/lib/achievements");
let time: typeof import("@/lib/time");

/** A published shift for Ann that ended `daysAgo` days ago, clocked in for. */
async function worked(daysAgo: number, showTypeId: number, positionId: number) {
  const day = time.addDays(time.today(), -daysAgo);
  const [e] = await d.db
    .insert(d.s.events)
    .values({ title: `Game ${day}`, showTypeId, callTime: `${day} 09:00:00`, startsAt: `${day} 09:00:00`, endsAt: `${day} 12:00:00` })
    .returning();
  const [s] = await d.db
    .insert(d.s.shifts)
    .values({
      eventId: e.id,
      positionId,
      personId: d.ann.id,
      status: "confirmed",
      startsAt: `${day} 09:00:00`,
      endsAt: `${day} 12:00:00`,
      publishedAt: `${day} 08:00:00`,
    })
    .returning();
  await d.db.insert(d.s.timePunches).values({ personId: d.ann.id, shiftId: s.id, clockIn: `${day} 09:00:00`, clockOut: `${day} 12:00:00` });
}

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/staff/achievements/actions");
  lib = await import("@/lib/achievements");
  time = await import("@/lib/time");
  await worked(3, d.show.id, d.camera.id);
  await worked(2, d.show.id, d.camera.id);
});

describe("achievements", () => {
  it("lets only administrators make them, and unlocks shift counts and first shifts at a position on their own", async () => {
    await signInAs(d.ann.id);
    await expect(actions.saveAchievement(null, form({ name: "Nope", rule: "manual", active: "on" }))).rejects.toThrow();

    await signInAs(d.admin.id);
    const r = await actions.saveAchievement(
      null,
      form({ name: "Two Down", badge: "🎬", rule: "shifts", count: 2, period: "all_time", active: "on" }),
    );
    expect(r.ok).toMatch(/1 person unlocked it/);
    expect((await lib.achievementsOf(d.ann.id)).map((a) => a.name)).toEqual(["Two Down"]);
    // Saving again doesn't give it twice.
    const [two] = (await lib.listAchievements()).filter((a) => a.name === "Two Down");
    expect(two.ruleText).toBe("Work 2 shifts");
    await actions.saveAchievement(null, form({ id: two.id, name: "Two Down", rule: "shifts", count: 2, period: "all_time", active: "on" }));
    expect(await lib.achievementsOf(d.ann.id)).toHaveLength(1);

    // Three shifts needed on a show type nobody worked: nothing.
    const [other] = await d.db.insert(d.s.showTypes).values({ name: "Linear broadcast", color: "blue" }).returning();
    await actions.saveAchievement(
      null,
      form({ name: "Linear Three", rule: "shifts", count: 1, period: "school_year", showTypeIds: other.id, active: "on" }),
    );
    expect((await lib.achievementsOf(d.ann.id)).some((a) => a.name === "Linear Three")).toBe(false);
    // Several show types: a shift on any of them counts, and a training show type left unchecked doesn't.
    const [training] = await d.db.insert(d.s.showTypes).values({ name: "Training", color: "gray" }).returning();
    await actions.saveAchievement(
      null,
      form({ name: "Games Only", rule: "shifts", count: 1, period: "all_time", showTypeIds: [other.id, d.show.id], active: "on" }),
    );
    expect((await lib.achievementsOf(d.ann.id)).some((a) => a.name === "Games Only")).toBe(true);
    const games = (await lib.listAchievements()).find((a) => a.name === "Games Only")!;
    expect(games.showTypeIds.sort()).toEqual([other.id, d.show.id].sort());
    expect(games.ruleText).toMatch(/^Work 1 shift on .+ or .+$/);
    await actions.saveAchievement(
      null,
      form({ name: "Trainings Only", rule: "shifts", count: 1, period: "all_time", showTypeIds: training.id, active: "on" }),
    );
    expect((await lib.achievementsOf(d.ann.id)).some((a) => a.name === "Trainings Only")).toBe(false);

    // First shift at a new position: once per position, with the position named.
    await actions.saveAchievement(null, form({ name: "New Seat", rule: "first_position", active: "on" }));
    await worked(1, d.show.id, d.director.id);
    expect(await lib.checkAchievements({ force: true })).toBeGreaterThan(0);
    const seats = (await lib.achievementsOf(d.ann.id)).filter((a) => a.name === "New Seat").map((a) => a.detail);
    expect(seats.sort()).toEqual([d.camera.name, d.director.name].sort());
    expect(await lib.checkAchievements({ force: true })).toBe(0);
    // The hourly check runs once an hour.
    await lib.checkAchievements();
    expect(await lib.checkAchievements()).toBe(0);

    // Recent unlocks tell the person.
    const notes = await d.db.select().from(d.s.notifications);
    expect(notes.some((n) => n.personId === d.ann.id && /Achievement unlocked: Two Down/.test(n.message))).toBe(true);
  });

  it("gives one by hand once, with a note, and takes it back", async () => {
    await signInAs(d.admin.id);
    await actions.saveAchievement(null, form({ name: "Team Player", rule: "manual", active: "on" }));
    const team = (await lib.listAchievements()).find((a) => a.name === "Team Player")!;
    const r = await actions.giveAchievement(null, form({ achievementId: team.id, personIds: [d.ben.id, d.cal.id], note: "Great weekend." }));
    expect(r.ok).toMatch(/2 people/);
    expect((await actions.giveAchievement(null, form({ achievementId: team.id, personIds: [d.ben.id] }))).error).toMatch(/already has/);
    const [ben] = await lib.achievementsOf(d.ben.id);
    expect(ben).toMatchObject({ name: "Team Player", note: "Great weekend.", awardedBy: "Ada Tester" });
    await actions.removeEarned(form({ id: ben.id }));
    expect(await lib.achievementsOf(d.ben.id)).toEqual([]);
  });
});
