import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// Jake's Oct 29 asks: Pay for This Game, Delete All on Staff › Inactive, and the achievement tracker.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let eventId: number;

beforeAll(async () => {
  d = await seedDepartment();
  const [game] = await d.db
    .insert(d.s.events)
    .values({
      title: "Holiday Classic",
      showTypeId: d.show.id,
      callTime: "2026-12-26 17:00:00",
      startsAt: "2026-12-26 19:00:00",
      endsAt: "2026-12-26 21:00:00",
    })
    .returning();
  eventId = game.id;
});

describe("pay for this game", () => {
  it("replaces the usual rate on that game only, and blank goes back", async () => {
    const { saveGamePay } = await import("@/app/events/[id]/game-pay-actions");
    const { payRateLookup } = await import("@/lib/data");

    await signInAs(d.sched.id);
    await expect(saveGamePay(null, form({ eventId, positionId: [d.camera.id], [`rate_${d.camera.id}`]: "20" }))).rejects.toThrow();

    await signInAs(d.admin.id);
    expect((await saveGamePay(null, form({ eventId, positionId: [d.camera.id], [`rate_${d.camera.id}`]: "abc" }))).error).toMatch(/dollars/);
    expect((await saveGamePay(null, form({ eventId, positionId: [d.camera.id], [`rate_${d.camera.id}`]: "20" }))).ok).toMatch(/Saved/);
    let rateOf = await payRateLookup();
    expect(rateOf(d.ann.id, d.camera.id, "Digital broadcast", eventId)?.cents).toBe(2000);
    expect(rateOf(d.ann.id, d.camera.id, "Digital broadcast", eventId + 1)?.cents).toBe(1250);
    expect(rateOf(d.ann.id, d.camera.id, "Digital broadcast")?.cents).toBe(1250);

    expect((await saveGamePay(null, form({ eventId, positionId: [d.camera.id], [`rate_${d.camera.id}`]: "" }))).ok).toMatch(/Saved/);
    rateOf = await payRateLookup();
    expect(rateOf(d.ann.id, d.camera.id, "Digital broadcast", eventId)?.cents).toBe(1250);
  });

  it("still pays full-time staff nothing", async () => {
    const { gameRate } = await import("@/lib/pay");
    expect(gameRate("full_time", "Linear broadcast", null, 9000).cents).toBe(0);
    expect(gameRate("student", "Linear broadcast", null, 9000)).toEqual({ basis: "linear", cents: 9000 });
  });
});

describe("delete all inactive", () => {
  it("deletes only inactive people, never the administrator, and opens their upcoming shifts", async () => {
    const { eq, inArray } = await import("drizzle-orm");
    const { deletePeople } = await import("@/app/actions");
    await d.db
      .update(d.s.people)
      .set({ active: false })
      .where(inArray(d.s.people.id, [d.ben.id, d.cal.id]));
    const [spot] = await d.db
      .insert(d.s.shifts)
      .values({
        eventId,
        positionId: d.camera.id,
        personId: d.ben.id,
        status: "confirmed",
        startsAt: "2026-12-26 17:00:00",
        endsAt: "2026-12-26 21:00:00",
      })
      .returning();

    await signInAs(d.sched.id);
    await expect(deletePeople(form({ ids: [d.ben.id] }))).rejects.toThrow();

    await signInAs(d.admin.id);
    await deletePeople(form({ ids: [d.ben.id, d.cal.id, d.ann.id, d.admin.id] }));
    const rows = await d.db.select().from(d.s.people);
    const removed = (pid: number) => rows.find((r) => r.id === pid)!.removedAt != null;
    expect([removed(d.ben.id), removed(d.cal.id), removed(d.ann.id), removed(d.admin.id)]).toEqual([true, true, false, false]);
    const [after] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.id, spot.id));
    expect(after).toMatchObject({ personId: null, status: "open" });
  });
});

describe("achievement tracker", () => {
  it("lists everyone on staff with what they've earned", async () => {
    const { achievementTracker } = await import("@/lib/achievements");
    const [a] = await d.db
      .insert(d.s.achievements)
      .values({ name: "Team Player", badge: "🤝", rule: "manual", createdAt: "2026-10-29 09:00:00" })
      .returning();
    await d.db.insert(d.s.personAchievements).values({ achievementId: a.id, personId: d.ann.id, awardedAt: "2026-10-29 09:00:00" });
    const rows = await achievementTracker();
    expect(rows.find((r) => r.id === d.ann.id)!.earned.map((e) => e.name)).toEqual(["Team Player"]);
    expect(rows.find((r) => r.id === d.admin.id)!.earned).toEqual([]);
    expect(rows.some((r) => r.id === d.ben.id)).toBe(false);
  });
});

describe("clear staff", () => {
  it("deletes everyone but the administrator doing it, only after typing DELETE", async () => {
    const { clearStaff } = await import("@/app/actions");
    await signInAs(d.sched.id);
    await expect(clearStaff(null, form({ confirm: "DELETE" }))).rejects.toThrow();
    await signInAs(d.admin.id);
    expect((await clearStaff(null, form({ confirm: "delete it" }))).error).toMatch(/DELETE/);
    expect((await clearStaff(null, form({ confirm: "DELETE" }))).ok).toMatch(/Deleted/);
    const left = (await d.db.select().from(d.s.people)).filter((p) => p.removedAt == null);
    expect(left.map((p) => p.id)).toEqual([d.admin.id]);
  });
});

describe("sports on a show type", () => {
  it("saves a sport's positions, lists them, and New Game uses the sport's positions and saves the sport", async () => {
    const { saveSport, deleteSport } = await import("@/app/staff/show-types/sport-actions");
    const { createEvent } = await import("@/app/actions");
    const { listShowTypesWithPositions } = await import("@/lib/data");
    const { eq } = await import("drizzle-orm");
    await signInAs(d.sched.id);
    await expect(saveSport(null, form({ showTypeId: d.show.id, name: "Volleyball", [`pos-${d.camera.id}`]: "on" }))).rejects.toThrow();
    await signInAs(d.admin.id);
    expect((await saveSport(null, form({ showTypeId: d.show.id, name: "Volleyball" }))).error).toMatch(/at least one/);
    expect(
      (await saveSport(null, form({ showTypeId: d.show.id, name: "Volleyball", [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: 3 }))).ok,
    ).toBe("Added Volleyball.");
    expect((await saveSport(null, form({ showTypeId: d.show.id, name: "volleyball", [`pos-${d.camera.id}`]: "on" }))).error).toMatch(/already/);
    const sport = (await listShowTypesWithPositions()).find((t) => t.id === d.show.id)!.sports[0];
    expect(sport).toMatchObject({ name: "Volleyball", positions: [{ positionId: d.camera.id, count: 3 }] });

    await createEvent(
      form({
        stay: "1",
        day: "2026-11-20",
        showTypeId: d.show.id,
        title: "Volleyball vs. State",
        sport: "Volleyball",
        start: "17:00",
        onAir: "18:00",
        end: "21:00",
        [`pos-${d.camera.id}`]: "on",
        [`count-${d.camera.id}`]: 3,
      }),
    );
    const [game] = await d.db.select().from(d.s.events).where(eq(d.s.events.title, "Volleyball vs. State"));
    expect(game.sport).toBe("Volleyball");
    expect((await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.eventId, game.id))).length).toBe(3);

    await deleteSport(form({ sportId: sport.id }));
    expect((await listShowTypesWithPositions()).find((t) => t.id === d.show.id)!.sports).toEqual([]);
  });
});
