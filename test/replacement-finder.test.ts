import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { seedDepartment, signInAs } from "./harness";

// Replacement Finder on the Game Day Board: Administrators and Full-Time Staff only, enforced on the server.
let d: Awaited<ReturnType<typeof seedDepartment>>;

beforeAll(async () => {
  d = await seedDepartment();
});

describe("Replacement Finder", () => {
  it("refuses employees and signed-out visitors on the server", async () => {
    const { findReplacements } = await import("@/app/actions");
    await signInAs(d.ann.id);
    await expect(findReplacements(1)).rejects.toThrow();
    await signInAs(null);
    await expect(findReplacements(1)).rejects.toThrow();
  });

  it("answers Full-Time Staff and administrators, and rejects a bad shift id", async () => {
    const { findReplacements } = await import("@/app/actions");
    await signInAs(d.sched.id);
    expect(await findReplacements(-5)).toEqual({ error: "Pick a shift first." });
    await signInAs(d.admin.id);
    expect(await findReplacements(NaN)).toEqual({ error: "Pick a shift first." });
  });

  it("lists only people who are free, under their hours and qualified", async () => {
    const { findReplacements } = await import("@/app/actions");
    const { db, s } = d;
    const day = "2031-03-10";
    const [ev] = await db
      .insert(s.events)
      .values({
        title: "Replacement Game",
        venue: "Arena",
        startsAt: `${day} 18:00:00`,
        endsAt: `${day} 21:00:00`,
        callTime: `${day} 16:00:00`,
        showTypeId: d.show.id,
      })
      .returning();
    const [shift] = await db
      .insert(s.shifts)
      .values({
        eventId: ev.id,
        positionId: d.camera.id,
        personId: d.ann.id,
        startsAt: `${day} 16:00:00`,
        endsAt: `${day} 21:00:00`,
        status: "confirmed",
      })
      .returning();
    // Ben is unavailable that day; Cal is free; Ann holds the shift, so she isn't her own replacement.
    await db.insert(s.unavailability).values({ personId: d.ben.id, day });
    await signInAs(d.admin.id);
    const found = await findReplacements(shift.id);
    expect(found.people?.map((p) => p.id)).toEqual([d.cal.id]);
    expect(found.people?.[0]).not.toHaveProperty("hourlyRateCents");
    // Full-Time Staff get the same answer.
    await signInAs(d.sched.id);
    expect((await findReplacements(shift.id)).people?.map((p) => p.id)).toEqual([d.cal.id]);
  });

  it("reuses pickupCandidates and never returns pay", () => {
    const src = readFileSync("src/app/actions/pickups.ts", "utf8");
    const body = src.slice(src.indexOf("export async function findReplacements"), src.indexOf("export type CrewMember"));
    expect(body).toContain("pickupCandidates(");
    expect(body).toContain('requireRole("scheduler")');
    expect(body).not.toMatch(/rate|pay/i);
  });

  it("puts the button on the board", () => {
    const src = readFileSync("src/app/time-clock/board/page.tsx", "utf8");
    expect(src).toContain("<ReplacementFinder");
  });
});
