import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// Jake, 2026-11-17: leave answers, Running Late, Import Classes, Use Crew From, Search Everything and Quiet Hours.

let d: Awaited<ReturnType<typeof seedDepartment>>;

beforeAll(async () => {
  d = await seedDepartment();
});

async function game(title: string, callTime: string, endsAt: string, cameras = 2) {
  const [event] = await d.db
    .insert(d.s.events)
    .values({ title, showTypeId: d.show.id, sport: "volleyball", callTime, startsAt: callTime, endsAt })
    .returning();
  const spots = await d.db
    .insert(d.s.shifts)
    .values(Array.from({ length: cameras }, () => ({ eventId: event.id, positionId: d.camera.id, startsAt: callTime, endsAt })))
    .returning();
  return { event, spots };
}

describe("leave answers", () => {
  it("tells the person when their leave is approved, and when an approval is taken back", async () => {
    const { eq, desc } = await import("drizzle-orm");
    const [leave] = await d.db
      .insert(d.s.leaveRequests)
      .values({ personId: d.ann.id, startDay: "2027-02-01", endDay: "2027-02-02", createdAt: "2026-11-17 10:00:00" })
      .returning();
    const { approveLeave, denyLeave } = await import("@/app/actions/leave");
    await signInAs(d.admin.id);
    await approveLeave(form({ id: leave.id }));
    let [note] = await d.db
      .select()
      .from(d.s.notifications)
      .where(eq(d.s.notifications.personId, d.ann.id))
      .orderBy(desc(d.s.notifications.id))
      .limit(1);
    expect(note.message).toMatch(/^Leave approved/);
    await denyLeave(form({ id: leave.id }));
    [note] = await d.db.select().from(d.s.notifications).where(eq(d.s.notifications.personId, d.ann.id)).orderBy(desc(d.s.notifications.id)).limit(1);
    expect(note.message).toMatch(/^Leave approval taken back/);
  });
});

describe("Running Late", () => {
  it("records how late, only for the person's own published shift on game day", async () => {
    const { eq } = await import("drizzle-orm");
    const { addMinutes, nowLocal } = await import("@/lib/time");
    const start = addMinutes(nowLocal(), 60).slice(0, 16) + ":00";
    const { spots } = await game("Volleyball vs. Lakeview", start, addMinutes(start, 180));
    await d.db.update(d.s.shifts).set({ personId: d.ben.id, status: "confirmed", publishedAt: nowLocal() }).where(eq(d.s.shifts.id, spots[0].id));
    const { reportRunningLate } = await import("@/app/actions/clock");
    await signInAs(d.cal.id);
    expect((await reportRunningLate(null, form({ shiftId: spots[0].id, minutes: 10 })))?.error).toBeTruthy();
    await signInAs(d.ben.id);
    expect((await reportRunningLate(null, form({ shiftId: spots[0].id, minutes: 7 })))?.error).toBeTruthy();
    expect((await reportRunningLate(null, form({ shiftId: spots[0].id, minutes: 10 })))?.ok).toBeTruthy();
    const [row] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.id, spots[0].id));
    expect(row.runningLateMinutes).toBe(10);
    // Giving the shift to someone else clears it.
    await d.db.update(d.s.shifts).set({ personId: d.cal.id }).where(eq(d.s.shifts.id, spots[0].id));
    const [after] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.id, spots[0].id));
    expect(after.runningLateMinutes).toBeNull();
  });
});

describe("Import Classes", () => {
  it("adds weekly classes once, as repeating times", async () => {
    const { eq } = await import("drizzle-orm");
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "SUMMARY:COMM 1000",
      "DTSTART;TZID=America/Chicago:20260818T093000",
      "DTEND;TZID=America/Chicago:20260818T104500",
      "RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20271204T000000Z",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const { importClasses } = await import("@/app/actions/availability");
    const [ann] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.ann.id));
    await signInAs(d.ann.id);
    const send = () => {
      const f = form({ token: ann.scheduleToken });
      f.set("calendar", new File([ics], "classes.ics", { type: "text/calendar" }));
      return importClasses(null, f);
    };
    expect((await send())?.ok).toMatch(/Added 1 class/);
    expect((await send())?.ok).toMatch(/already/);
    const slots = await d.db.select().from(d.s.availabilitySlots).where(eq(d.s.availabilitySlots.personId, d.ann.id));
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({ repeatDays: "2,4", notes: "Class", untilDay: "2027-12-03" }); // no course titles kept (security review, 2026-11-18)
  });
});

describe("Use Crew From", () => {
  it("fills empty spots with an earlier game's crew who are free", async () => {
    const { eq, inArray } = await import("drizzle-orm");
    const before = await game("Volleyball vs. Old Town", "2027-03-01 17:00:00", "2027-03-01 20:00:00");
    await d.db.update(d.s.shifts).set({ personId: d.ann.id, status: "confirmed" }).where(eq(d.s.shifts.id, before.spots[0].id));
    await d.db.update(d.s.shifts).set({ personId: d.ben.id, status: "confirmed" }).where(eq(d.s.shifts.id, before.spots[1].id));
    const next = await game("Volleyball vs. New Town", "2027-03-08 17:00:00", "2027-03-08 20:00:00");
    // Ben can't work that day.
    await d.db.insert(d.s.unavailability).values({ personId: d.ben.id, day: "2027-03-08", reason: "Exam" });
    const { copyCrewFrom, crewSources } = await import("@/app/actions/games");
    await signInAs(d.admin.id);
    expect((await crewSources(next.event.id)).games?.map((g) => g.id)).toContain(before.event.id);
    const r = await copyCrewFrom(next.event.id, before.event.id);
    expect(r.ok).toMatch(/Added 1 person/);
    expect(r.ok).toMatch(/Ben/);
    const rows = await d.db
      .select()
      .from(d.s.shifts)
      .where(
        inArray(
          d.s.shifts.id,
          next.spots.map((s) => s.id),
        ),
      );
    expect(rows.map((s) => s.personId).sort()).toEqual([d.ann.id, null].sort());
    expect(rows.every((s) => !s.publishedAt)).toBe(true);
  });
});

describe("Search Everything", () => {
  it("finds people and games for schedulers, and only pages and help for employees", async () => {
    const { searchEverything } = await import("@/app/search-actions");
    await signInAs(d.admin.id);
    const hits = await searchEverything("ann");
    expect(hits.some((h) => h.group === "People" && h.title === "Tester, Ann")).toBe(true);
    expect((await searchEverything("new town")).some((h) => h.group === "Games")).toBe(true);
    expect((await searchEverything("logo")).some((h) => h.group === "Settings")).toBe(true);
    await signInAs(d.ann.id);
    const mine = await searchEverything("ann");
    expect(mine.some((h) => h.group === "People")).toBe(false);
    expect((await searchEverything("payroll")).some((h) => h.title === "Payroll")).toBe(false);
  });
});

describe("Quiet Hours", () => {
  it("saves a window and turns it off", async () => {
    const { eq } = await import("drizzle-orm");
    const { saveQuietHours } = await import("@/app/notification-actions");
    await signInAs(d.cal.id);
    expect((await saveQuietHours(null, form({ on: "on", from: "22:00", to: "22:00" })))?.error).toBeTruthy();
    expect((await saveQuietHours(null, form({ on: "on", from: "23:00", to: "07:00" })))?.ok).toBeTruthy();
    let [cal] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.cal.id));
    expect([cal.quietFrom, cal.quietTo]).toEqual(["23:00", "07:00"]);
    await saveQuietHours(null, form({}));
    [cal] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.cal.id));
    expect(cal.quietFrom).toBeNull();
  });
});
