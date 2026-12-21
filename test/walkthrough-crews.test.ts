import { beforeAll, describe, expect, it } from "vitest";
import { seedDepartment, signInAs } from "./harness";

let d: Awaited<ReturnType<typeof seedDepartment>>;
beforeAll(async () => {
  d = await seedDepartment();
});

// Walkthrough build (Dec 21): Saved Crews, Suggested Crew and Change Game Time.

async function game(title: string, day: string, cameras = 2) {
  const callTime = `${day} 17:00:00`;
  const endsAt = `${day} 20:00:00`;
  const [event] = await d.db
    .insert(d.s.events)
    .values({ title, showTypeId: d.show.id, sport: "soccer", callTime, startsAt: callTime, endsAt })
    .returning();
  const spots = await d.db
    .insert(d.s.shifts)
    .values(Array.from({ length: cameras }, () => ({ eventId: event.id, positionId: d.camera.id, startsAt: callTime, endsAt })))
    .returning();
  return { event, spots };
}

describe("Saved Crews", () => {
  it("saves a crew and fills another game's empty spots, skipping anyone busy", async () => {
    const { eq } = await import("drizzle-orm");
    const first = await game("Soccer vs. A", "2027-04-01");
    await d.db.update(d.s.shifts).set({ personId: d.ann.id, status: "confirmed" }).where(eq(d.s.shifts.id, first.spots[0].id));
    await d.db.update(d.s.shifts).set({ personId: d.ben.id, status: "confirmed" }).where(eq(d.s.shifts.id, first.spots[1].id));
    const { saveCrewAs, savedCrewList, applySavedCrew, deleteSavedCrew } = await import("@/app/actions/crews");
    await signInAs(d.admin.id);
    expect((await saveCrewAs(first.event.id, "  ")).error).toBeTruthy();
    expect((await saveCrewAs(first.event.id, "Spring Soccer")).ok).toMatch(/Saved/);
    const next = await game("Soccer vs. B", "2027-04-08");
    await d.db.insert(d.s.unavailability).values({ personId: d.ben.id, day: "2027-04-08", reason: "Exam" });
    const list = await savedCrewList(next.event.id);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: "Spring Soccer", people: 2 });
    const r = await applySavedCrew(next.event.id, list[0].id);
    expect(r.ok).toMatch(/Added 1 person/);
    const rows = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.eventId, next.event.id));
    expect(rows.map((s) => s.personId).filter(Boolean)).toEqual([d.ann.id]);
    expect(rows.every((s) => s.publishedAt === null)).toBe(true);
    // Only the person who saved it, or an administrator, can delete.
    await signInAs(d.sched.id);
    expect((await deleteSavedCrew(list[0].id)).error ?? "").toBeDefined();
    await signInAs(d.admin.id);
    expect((await deleteSavedCrew(list[0].id)).ok).toMatch(/Deleted/);
  });
});

describe("Suggested Crew", () => {
  it("ranks people who worked the position before first, and adds only what is kept", async () => {
    const { eq } = await import("drizzle-orm");
    const past = await game("Soccer vs. Past", "2027-05-01", 1);
    await d.db.update(d.s.shifts).set({ personId: d.cal.id, status: "confirmed" }).where(eq(d.s.shifts.id, past.spots[0].id));
    const next = await game("Soccer vs. Next", "2027-05-08", 1);
    const { suggestCrew, applySuggestedCrew } = await import("@/app/actions/crews");
    await signInAs(d.admin.id);
    const r = await suggestCrew(next.event.id);
    expect(r.suggestions).toHaveLength(1);
    // Whoever has the most past Camera shifts on this show type is suggested first.
    expect(r.suggestions![0].personId).not.toBe(d.sched.id);
    expect(r.suggestions![0].reason).toMatch(/Worked Camera \d+ times?/);
    // Nothing is placed until it is applied; applying nothing adds nobody.
    expect((await applySuggestedCrew(next.event.id, [])).error).toBeTruthy();
    const ok = await applySuggestedCrew(next.event.id, [{ shiftId: next.spots[0].id, personId: r.suggestions![0].personId }]);
    expect(ok.ok).toMatch(/Added 1 person/);
  });
});

describe("Change Game Time", () => {
  it("moves the game and every shift together, and un-publishes them", async () => {
    const { eq } = await import("drizzle-orm");
    const g = await game("Soccer vs. Move", "2027-06-01", 1);
    await d.db
      .update(d.s.shifts)
      .set({ personId: d.ann.id, status: "confirmed", publishedAt: "2027-05-30 09:00:00" })
      .where(eq(d.s.shifts.id, g.spots[0].id));
    const { shiftWholeGame } = await import("@/app/actions/crews");
    await signInAs(d.admin.id);
    expect((await shiftWholeGame(g.event.id, "2027-06-01T17:00")).error).toMatch(/already/);
    expect((await shiftWholeGame(g.event.id, "2027-06-01T19:30")).ok).toMatch(/2\.5 hrs/);
    const [ev] = await d.db.select().from(d.s.events).where(eq(d.s.events.id, g.event.id));
    expect(ev.startsAt).toBe("2027-06-01 19:30:00");
    expect(ev.callTime).toBe("2027-06-01 19:30:00");
    expect(ev.endsAt).toBe("2027-06-01 22:30:00");
    const [sh] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.id, g.spots[0].id));
    expect(sh.startsAt).toBe("2027-06-01 19:30:00");
    expect(sh.publishedAt).toBeNull();
  });
});

describe("Season Over Season", () => {
  it("adds up finished shifts by season, person and sport", async () => {
    const { seasonComparison } = await import("@/lib/data");
    const { nowLocal } = await import("@/lib/time");
    const { seasonOf } = await import("@/lib/season-stats");
    const cur = Number(seasonOf(nowLocal().slice(0, 10)).from.slice(0, 4));
    const mk = async (title: string, year: number) => {
      const g = await game(title, `${year}-10-05`, 1);
      await d.db
        .update(d.s.shifts)
        .set({ personId: d.cal.id, status: "confirmed" })
        .where((await import("drizzle-orm")).eq(d.s.shifts.id, g.spots[0].id));
    };
    await mk("Soccer vs. Old", cur - 1);
    await mk("Soccer vs. Older", cur - 1);
    const r = await seasonComparison(4);
    expect(r.seasons).toHaveLength(4);
    const cal = r.people.find((p) => p.key === String(d.cal.id))!;
    expect(cal.shifts[2]).toBe(2);
    expect(cal.hours[2]).toBe(6);
    expect(r.sports.find((s) => s.name.toLowerCase().includes("soccer"))?.shifts[2]).toBeGreaterThanOrEqual(2);
  });
});

describe("Change Game Time with two crews", () => {
  it("moves both crews of one game and every shift, keeping relative call times", async () => {
    const { eq } = await import("drizzle-orm");
    const day = "2027-07-10";
    const [vb] = await d.db.insert(d.s.showTypes).values({ name: "Videoboard test", color: "blue" }).returning();
    const a = await game("Soccer two crews", day, 1);
    const [b] = await d.db
      .insert(d.s.events)
      .values({
        title: "Soccer two crews (videoboard)",
        showTypeId: vb.id,
        callTime: `${day} 15:00:00`,
        startsAt: `${day} 17:00:00`,
        endsAt: `${day} 20:00:00`,
        groupId: a.event.id,
      })
      .returning();
    const [bs] = await d.db
      .insert(d.s.shifts)
      .values({ eventId: b.id, positionId: d.camera.id, startsAt: `${day} 15:00:00`, endsAt: `${day} 20:00:00` })
      .returning();
    await d.db
      .update(d.s.shifts)
      .set({ personId: d.ben.id, status: "confirmed", publishedAt: "2027-07-01 09:00:00" })
      .where(eq(d.s.shifts.id, bs.id));
    const { shiftWholeGame } = await import("@/app/actions/crews");
    await signInAs(d.admin.id);
    // Moving it from the first crew's page moves the second crew too.
    expect((await shiftWholeGame(a.event.id, `${day}T18:00`)).ok).toMatch(/1 hr/);
    const [ea] = await d.db.select().from(d.s.events).where(eq(d.s.events.id, a.event.id));
    const [eb] = await d.db.select().from(d.s.events).where(eq(d.s.events.id, b.id));
    expect(ea.startsAt).toBe(`${day} 18:00:00`);
    expect(eb.startsAt).toBe(`${day} 18:00:00`);
    expect(eb.callTime).toBe(`${day} 16:00:00`);
    const [sb] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.id, bs.id));
    expect(sb.startsAt).toBe(`${day} 16:00:00`);
    expect(sb.endsAt).toBe(`${day} 21:00:00`);
    expect(sb.publishedAt).toBeNull();
  });
});
