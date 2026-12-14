import { beforeAll, describe, expect, it } from "vitest";
import { crewCallTimes, defaultCallRules } from "@/lib/call-rules";
import { clockContext, clockStatus, shouldBeClockedIn, type ClockShift } from "@/lib/clock-status";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

let d: Awaited<ReturnType<typeof seedDepartment>>;
beforeAll(async () => {
  d = await seedDepartment();
});

// Dec 13 list (Jake): Add Game call time, Game Day Board and Time Clock counts, the Publish badge, and feedback on
// No-show and Excused.

describe("Add Game call time", () => {
  const rules = defaultCallRules([{ id: 1, name: "Digital Broadcast" }], [{ id: 10, name: "Camera" }]);

  it("keeps the typed call time when no rule covers the crew", () => {
    // Show type 99 has no rule, so every position starts at the typed 3:00 PM.
    const crew = crewCallTimes(rules, { showTypeId: 99, sport: null, startsAt: "2026-12-05 19:00:00" }, [10, 11], "2026-12-05 15:00:00");
    expect(crew.callTime).toBe("2026-12-05 15:00:00");
    expect(crew.startOf(10)).toBe("2026-12-05 15:00:00");
  });

  it("changes it only when a rule matches", () => {
    // Digital broadcast calls 3 hours before the 7:00 PM game.
    const crew = crewCallTimes(rules, { showTypeId: 1, sport: null, startsAt: "2026-12-05 19:00:00" }, [10], "2026-12-05 15:00:00");
    expect(crew.callTime).toBe("2026-12-05 16:00:00");
  });

  describe("saved by New Game", () => {
    const add = async (fields: Record<string, string | number>) => {
      const { createEvent } = await import("@/app/actions");
      const to = await redirectOf(
        createEvent(
          form({
            title: "Soccer",
            showTypeId: d.show.id,
            day: "2026-12-05",
            start: "15:00",
            onAir: "19:00",
            end: "22:00",
            [`pos-${d.camera.id}`]: "on",
            [`count-${d.camera.id}`]: 1,
            ...fields,
          }),
        ),
      );
      const { getEvent } = await import("@/lib/data");
      return (await getEvent(Number(to.split("/").pop()!.split("?")[0])))!;
    };

    it("saves the typed 3:00 PM when the form sent no matching rule, and the Activity log says the same", async () => {
      await signInAs(d.admin.id);
      const game = await add({ callRules: "0" });
      expect(game.callTime).toBe("2026-12-05 15:00:00");
      expect(game.shifts[0].startsAt).toBe("2026-12-05 15:00:00");
      const log = await d.db.select().from(d.s.auditLog);
      expect(log.some((l) => l.action === "game.created" && l.summary.includes("Dec 5 3p."))).toBe(true);
    });

    it("logs the call time a rule set, not the typed one", async () => {
      const game = await add({ callRules: "1", title: "Rule Game" });
      expect(game.callTime).toBe("2026-12-05 16:00:00");
      const log = await d.db.select().from(d.s.auditLog);
      expect(log.some((l) => l.summary.includes("Rule Game") && l.summary.includes("Dec 5 4p."))).toBe(true);
    });
  });
});

describe("Game Day Board and Time Clock count from the same status", () => {
  const now = "2026-12-13 18:00:00";
  const shift = (id: number, personId: number | null, extra: Partial<ClockShift> = {}): ClockShift => ({
    id,
    personId,
    startsAt: "2026-12-13 17:00:00",
    ...extra,
  });
  const fullTime = new Set([9]);

  it("shows a clocked-in full-time person as in, not 'no clock-in'", () => {
    const ctx = clockContext([{ shiftId: 1, personId: 9, clockOut: null }], fullTime);
    expect(clockStatus(shift(1, 9), ctx, now)).toBe("in");
    expect(clockStatus(shift(2, 9), clockContext([], fullTime), now)).toBe("salaried");
  });

  it("counts someone on the clock under no shift as in, not missing", () => {
    const ctx = clockContext([{ shiftId: null, personId: 4, clockOut: null }], fullTime);
    expect(clockStatus(shift(3, 4), ctx, now)).toBe("in");
  });

  it("counts missing, running late and marked people the way the Time Clock list does", () => {
    const ctx = clockContext([{ shiftId: 10, personId: 1, clockOut: null }], fullTime);
    const crew = [
      shift(10, 1), // clocked in
      shift(11, 2), // missing
      shift(12, 3, { runningLateMinutes: 15, runningLateAt: "2026-12-13 16:30:00" }), // running late, started
      shift(13, 5, { attendance: "no_show" }), // marked
      shift(14, 6, { startsAt: "2026-12-13 19:00:00" }), // not started
      shift(15, 9), // full-time, never missing
    ];
    const states = crew.map((s) => clockStatus(s, ctx, now));
    expect(states).toEqual(["in", "late-missing", "running-late", "no_show", "due", "salaried"]);
    // Board Missing tile and the Time Clock "Should be clocked in" count are this one number.
    expect(crew.filter((s, i) => shouldBeClockedIn(states[i], s, now)).length).toBe(2);
  });
});

describe("Publish badge and attendance feedback", () => {
  it("counts what the Publish dialog opens on, not just the week in view", async () => {
    const actions = await import("@/app/actions");
    const tools = await import("@/app/schedule/tools-actions");
    const time = await import("@/lib/time");
    await signInAs(d.admin.id);
    for (const [title, offset] of [
      ["Near", 2],
      ["Far", 40],
    ] as const)
      await redirectOf(
        actions.createEvent(
          form({
            title,
            showTypeId: d.show.id,
            day: time.addDays(time.today(), offset),
            start: "17:00",
            end: "20:00",
            [`pos-${d.camera.id}`]: "on",
            [`count-${d.camera.id}`]: 2,
          }),
        ),
      );
    const range = (await tools.unpublishedRange())!;
    const dialog = await tools.publishPreview({ from: range.from, to: time.addDays(range.to, 1) });
    expect(dialog.shifts).toBe(4);
    expect(await tools.unpublishedAheadCount()).toBe(dialog.shifts);
  });

  it("says what No-show did, or why it didn't", async () => {
    const { markAttendance } = await import("@/app/actions/timesheets");
    const time = await import("@/lib/time");
    const [event] = await d.db
      .insert(d.s.events)
      .values({ title: "Past Game", callTime: `${time.today()} 00:00:00`, startsAt: `${time.today()} 00:00:00`, endsAt: `${time.today()} 00:30:00` })
      .returning();
    const [started] = await d.db
      .insert(d.s.shifts)
      .values({
        eventId: event.id,
        positionId: d.camera.id,
        personId: d.ann.id,
        startsAt: `${time.today()} 00:00:00`,
        endsAt: `${time.today()} 00:30:00`,
      })
      .returning();
    const [future] = await d.db
      .insert(d.s.shifts)
      .values({
        eventId: event.id,
        positionId: d.camera.id,
        personId: d.ben.id,
        startsAt: `${time.addDays(time.today(), 2)} 00:00:00`,
        endsAt: `${time.addDays(time.today(), 2)} 01:00:00`,
      })
      .returning();
    await signInAs(d.admin.id);
    expect(await markAttendance(form({ shiftId: started.id, kind: "no_show" }))).toEqual({ ok: "Marked Ann Tester a no-show for Past Game." });
    expect(await markAttendance(form({ shiftId: started.id, kind: "clear" }))).toEqual({ ok: "Cleared the mark for Ann Tester." });
    expect(await markAttendance(form({ shiftId: future.id, kind: "excused" }))).toHaveProperty("error");
  });
});
