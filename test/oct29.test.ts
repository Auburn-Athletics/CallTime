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
    // "Upcoming" has to stay upcoming whenever this runs, so the shift is 30 days out (it was a fixed December date that went by).
    const { addDays, today } = await import("@/lib/time");
    const soon = addDays(today(), 30);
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
        startsAt: `${soon} 17:00:00`,
        endsAt: `${soon} 21:00:00`,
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

describe("second show type in a games import", () => {
  it("adds a second crew from the Second Show Type column, with the sport's positions when it has sports", async () => {
    const { importGames } = await import("@/app/schedule/import/actions");
    const { saveSport } = await import("@/app/staff/show-types/sport-actions");
    const { eq } = await import("drizzle-orm");
    await signInAs(d.admin.id);
    const [vb] = await d.db.insert(d.s.showTypes).values({ name: "Videoboard", color: "emerald" }).returning();
    await d.db.insert(d.s.showTypePositions).values({ showTypeId: vb.id, positionId: d.director.id, count: 1 });
    await saveSport(null, form({ showTypeId: vb.id, name: "Baseball", [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: 2 }));
    const csv = [
      "Date,Game,Show Type,Second Show Type,Sport,Call time,End",
      "12/5/2026,Baseball vs. Tech,Digital broadcast,Videoboard,Baseball,5:00 PM,9:00 PM",
      "12/6/2026,Bad second,Digital broadcast,Radio,,5:00 PM,9:00 PM",
    ].join("\n");
    const fd = (confirm: boolean) => {
      const f = new FormData();
      f.set("file", new File([csv], "season.csv", { type: "text/csv" }));
      if (confirm) f.set("confirm", "1");
      return f;
    };
    const check = await importGames(null, fd(false));
    expect(check!.problems.map((p) => p.message)).toEqual(['There\'s no show type called "Radio" for the second show type.']);
    expect(check!.sample[0]).toMatchObject({ showType: "Digital broadcast + Videoboard", spots: 5 });
    expect(await importGames(null, fd(true))).toMatchObject({ adding: 1, done: true });
    const games = await d.db.select().from(d.s.events).where(eq(d.s.events.title, "Baseball vs. Tech"));
    expect(games.map((g) => g.showTypeId).sort()).toEqual([d.show.id, vb.id].sort());
    const first = games.find((g) => g.showTypeId === d.show.id)!;
    expect(games.every((g) => g.groupId === first.id)).toBe(true);
    const vbShifts = await d.db
      .select()
      .from(d.s.shifts)
      .where(eq(d.s.shifts.eventId, games.find((g) => g.showTypeId === vb.id)!.id));
    expect(vbShifts.map((s) => s.positionId)).toEqual([d.camera.id, d.camera.id]);
  });
});

describe("student leadership team", () => {
  it("is hourly-only at $9 for students after migration 0052", async () => {
    const { readFileSync } = await import("node:fs");
    const { sql } = await import("drizzle-orm");
    const [p] = await d.db
      .insert(d.s.positions)
      .values({ name: "Student Leadership Team", hourlyRateCents: 1500, linearRateCents: 7000 })
      .returning();
    await d.db.insert(d.s.personPositions).values({ personId: d.ann.id, positionId: p.id, hourlyRateCents: 1500 });
    for (const stmt of readFileSync("drizzle/0052_student_leadership_hourly.sql", "utf8").split("--> statement-breakpoint"))
      await d.db.execute(sql.raw(stmt));
    const { personRate } = await import("@/lib/pay");
    const [pos] = (await d.db.select().from(d.s.positions)).filter((x) => x.id === p.id);
    const [own] = (await d.db.select().from(d.s.personPositions)).filter((x) => x.positionId === p.id);
    expect(pos).toMatchObject({ hourlyOnly: true, hourlyRateCents: 900, tesRateCents: null, linearRateCents: null });
    expect(personRate("student", "Linear broadcast", own, pos)).toEqual({ basis: "hourly", cents: 900, plain: true });
  });
});

describe("imports and sports", () => {
  it("won't give a show type with sports every position when the sport is missing, and a shift list uses the sport's positions", async () => {
    const { importGames } = await import("@/app/schedule/import/actions");
    const { eq } = await import("drizzle-orm");
    await signInAs(d.admin.id);
    const file = (csv: string, confirm = false) => {
      const f = new FormData();
      f.set("file", new File([csv], "x.csv", { type: "text/csv" }));
      if (confirm) f.set("confirm", "1");
      return f;
    };
    const games =
      "Date,Game,Show Type,Sport,Call time,End\n12/9/2026,No sport game,Videoboard,,5 PM,9 PM\n12/9/2026,Odd sport game,Videoboard,Curling,5 PM,9 PM";
    const check = await importGames(null, file(games));
    expect(check!.problems.map((p) => p.message)).toEqual([
      "Videoboard needs a Sport column: Baseball.",
      'Videoboard has no sport called "Curling". Use one of: Baseball.',
    ]);
    expect(check!.adding).toBe(0);

    const list =
      "Date,Game,Show Type,Sport,Position,Employee,Call Time,End Time\n12/10/2026,Baseball vs. Tech 2,Videoboard,Baseball,Camera,,5 PM,9 PM";
    expect(await importGames(null, file(list, true))).toMatchObject({ done: true });
    const [game] = await d.db.select().from(d.s.events).where(eq(d.s.events.title, "Baseball vs. Tech 2"));
    expect(game.sport).toBe("Baseball");
    // The file's Camera plus the sport's second Camera; not Videoboard's usual Director.
    expect((await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.eventId, game.id))).map((s) => s.positionId)).toEqual([
      d.camera.id,
      d.camera.id,
    ]);
  });
});
