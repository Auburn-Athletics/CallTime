import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { findHeader, parseHours, parseRange, parseWhen, planHistory } from "@/lib/history-import";
import { form, seedDepartment, signInAs } from "./harness";

// Import Work History (Jake, 2026-11-23): "import someone's work history from Humanity so they could have an
// accurate work history of their time here ... one massive excel with all employees' shifts on it or a single
// employee with their shifts."

const people = [
  { id: 1, firstName: "Ann", lastName: "Tester", email: "ann@example.edu", employeeId: "E-100" },
  { id: 2, firstName: "Ben", lastName: "Tester", email: "ben@example.edu" },
  { id: 3, firstName: "Ben", lastName: "Tester", email: "ben2@example.edu" },
];
const positions = [{ id: 7, name: "Camera" }];
const showTypes = [{ id: 9, name: "Digital broadcast" }];
const plan = (grid: (string | Date)[][], extra: Partial<Parameters<typeof planHistory>[1]> = {}) => {
  const h = findHeader(grid);
  if (!h) throw new Error("no header");
  return planHistory(grid, { headerAt: h.at, mapping: h.mapping, people, positions, showTypes, ...extra });
};

describe("reading Humanity's export", () => {
  it("reads dates, times, ranges and hours the ways exports write them", () => {
    expect(parseWhen("10/17/2026 5:30 PM")).toEqual({ day: "2026-10-17", time: "17:30" });
    expect(parseWhen("2026-10-17 17:30:00")).toEqual({ day: "2026-10-17", time: "17:30" });
    expect(parseWhen("Oct 17, 2026")).toEqual({ day: "2026-10-17" });
    expect(parseWhen("5:30pm")).toEqual({ time: "17:30" });
    expect(parseWhen(new Date(Date.UTC(1899, 11, 30, 18, 15)))).toEqual({ time: "18:15" });
    expect(parseWhen(new Date(Date.UTC(2025, 8, 6, 11, 0)))).toEqual({ day: "2025-09-06", time: "11:00" });
    expect(parseWhen("whenever")).toBeNull();
    expect(parseRange("5:30pm - 10pm")).toEqual(["17:30", "22:00"]);
    expect(parseRange("2026-10-17")).toBeNull();
    expect(parseHours("4.5")).toBe(270);
    expect(parseHours("4:15")).toBe(255);
    expect(parseHours("6 hrs")).toBe(360);
    expect(parseHours("lots")).toBeNull();
  });

  it("finds the columns by name, below a title row", () => {
    const h = findHeader([["Shifts Report: Fall 2025"], ["Employee", "Date", "Start Time", "End Time", "Total Hours", "Position", "Remote Site"]]);
    expect(h).toMatchObject({ at: 1, mapping: { employee: 0, date: 1, start: 2, end: 3, hours: 4, position: 5, location: 6 } });
  });

  it("matches everyone by name, email or employee ID, and lists the names it can't match", () => {
    const out = plan([
      ["Employee", "Email", "Date", "Start", "End", "Position", "Shift Title"],
      ["Tester, Ann", "", "9/6/2025", "11:00 AM", "3:30 PM", "Camera", "Football vs. Baylor"],
      ["", "ann@example.edu", "9/13/2025", "10 PM", "1 AM", "Replay", ""],
      ["Ben Tester", "", "9/13/2025", "6 PM", "9 PM", "Camera", ""],
      ["Zed Former", "", "9/14/2025", "6 PM", "9 PM", "Camera", ""],
      ["Zed Former", "", "9/15/2025", "6 PM", "9 PM", "Camera", ""],
      ["Total", "", "", "", "", "", ""],
      ["Ann Tester", "", "someday", "6 PM", "9 PM", "Camera", ""],
    ]);
    expect(out.rows.map((r) => [r.line, r.personId, r.startsAt, r.endsAt, r.minutes, r.positionId])).toEqual([
      [2, 1, "2025-09-06 11:00:00", "2025-09-06 15:30:00", 270, 7],
      // Past midnight is the next day.
      [3, 1, "2025-09-13 22:00:00", "2025-09-14 01:00:00", 180, null],
    ]);
    expect(out.unmatched).toEqual([
      { key: "zedformer", label: "Zed Former", rows: 2, reason: "none" },
      { key: "bentester", label: "Ben Tester", rows: 1, reason: "several" },
    ]);
    expect(out.problems).toEqual([{ line: 8, name: "Ann Tester", message: 'Couldn\'t read the date "someday". Use a date like 10/17/2026.' }]);
  });

  it("takes the administrator's picks for unmatched names, or leaves them out", () => {
    const out = plan(
      [
        ["Employee", "Date", "Hours"],
        ["Ben Tester", "9/13/2025", "3"],
        ["Zed Former", "9/14/2025", "2.5"],
      ],
      { picks: { bentester: 3, zedformer: 0 } },
    );
    expect(out.rows.map((r) => [r.personId, r.startsAt, r.minutes])).toEqual([[3, null, 180]]);
    expect(out.skippedByPick).toBe(1);
  });

  it("puts a one-employee file on that person, leaving out rows for anyone else", () => {
    const noNames = plan(
      [
        ["Date", "Shift", "Hours"],
        ["9/6/2025", "11am - 3pm", "3.75"],
      ],
      { mapping: { date: 0, start: 1, hours: 2 }, forPersonId: 2 },
    );
    // Humanity's hours (with unpaid breaks out) win over the times.
    expect(noNames.rows.map((r) => [r.personId, r.startsAt, r.endsAt, r.minutes])).toEqual([[2, "2025-09-06 11:00:00", "2025-09-06 15:00:00", 225]]);
    const bigFile = plan(
      [
        ["Employee ID", "Date", "Start", "End"],
        ["E-100", "9/6/2025", "11:00", "15:00"],
        ["E-200", "9/6/2025", "11:00", "15:00"],
      ],
      { forPersonId: 1 },
    );
    expect(bigFile.rows.map((r) => r.personId)).toEqual([1]);
    expect(bigFile.otherPeople).toBe(1);
  });
});

describe("Import Work History", () => {
  let d: Awaited<ReturnType<typeof seedDepartment>>;
  let importWorkHistory: typeof import("@/app/staff/import-history/actions").importWorkHistory;
  let undoHistoryImport: typeof import("@/app/staff/import-history/actions").undoHistoryImport;
  const csv = (rows: string[][]) => new File([rows.map((r) => r.join(",")).join("\n")], "humanity.csv", { type: "text/csv" });
  const send = (file: File, fields: Record<string, string | number> = {}) => {
    const f = form(fields);
    f.set("file", file);
    return importWorkHistory(null, f);
  };

  beforeAll(async () => {
    d = await seedDepartment();
    ({ importWorkHistory, undoHistoryImport } = await import("@/app/staff/import-history/actions"));
  });

  it("is for administrators only", async () => {
    await signInAs(d.sched.id);
    await expect(send(csv([["Employee", "Date", "Hours"]]))).rejects.toThrow();
  });

  it("checks, then imports, skipping duplicates and shifts already in CallTime, with no notices or payroll", async () => {
    await signInAs(d.admin.id);
    // Ben already has this shift on CallTime's schedule.
    const [game] = await d.db
      .insert(d.s.events)
      .values({
        title: "Soccer",
        callTime: "2025-09-20 17:00:00",
        startsAt: "2025-09-20 18:00:00",
        endsAt: "2025-09-20 20:00:00",
        showTypeId: d.show.id,
      })
      .returning();
    await d.db.insert(d.s.shifts).values({
      eventId: game.id,
      positionId: d.camera.id,
      personId: d.ben.id,
      status: "confirmed",
      startsAt: "2025-09-20 17:00:00",
      endsAt: "2025-09-20 20:00:00",
    });
    const file = csv([
      ["Employee", "Date", "Start Time", "End Time", "Position"],
      ["Ann Tester", "9/6/2025", "11:00 AM", "3:00 PM", "Camera"],
      ["Ann Tester", "9/6/2025", "11:00 AM", "3:00 PM", "Camera"],
      ["Ben Tester", "9/13/2025", "6:00 PM", "9:00 PM", "Replay"],
      ["Ben Tester", "9/20/2025", "5:00 PM", "8:00 PM", "Camera"],
      ["Zed Former", "9/20/2025", "5:00 PM", "8:00 PM", "Camera"],
    ]);
    const check = await send(file);
    expect(check).toMatchObject({ ready: 2, hours: 7, people: 2, duplicates: 1, inCallTime: 1 });
    expect(check?.unmatched.map((u) => u.label)).toEqual(["Zed Former"]);
    expect(await d.db.select().from(d.s.workHistory)).toEqual([]);

    const notices = (await d.db.select().from(d.s.notifications)).length;
    const done = await send(file, {
      confirm: 1,
      mapped: 1,
      ...Object.fromEntries(Object.entries(check!.mapping).map(([k, v]) => [`map_${k}`, v])),
      pick_zedformer: 0,
    });
    expect(done).toMatchObject({ done: true, ready: 2, skipped: 1 });
    expect((await d.db.select().from(d.s.notifications)).length).toBe(notices);
    // Nothing reaches the schedule.
    expect(await d.db.select().from(d.s.shifts)).toHaveLength(1);

    const { hoursWorked, workHistoryFor } = await import("@/lib/data");
    expect(await hoursWorked(d.ann.id, "2026-12-01")).toEqual({ shifts: 1, hours: 4 });
    expect((await workHistoryFor(d.ann.id)).map((r) => [r.day, r.positionName])).toEqual([["2025-09-06", "Camera"]]);

    // The Work History PDF counts them too.
    const { workHistory } = await import("@/lib/work-history");
    expect(await workHistory(d.ann.id, "2026-12-01 00:00:00", "2026-12-01")).toMatchObject({ shifts: 1, hours: 4, first: "2025-09-06 11:00:00" });

    // Importing the same file again adds nothing.
    expect(await send(file)).toMatchObject({ ready: 0, duplicates: 3 });
  });

  it("imports one employee's file and can be undone", async () => {
    await signInAs(d.admin.id);
    const out = await send(
      csv([
        ["Date", "Start", "End"],
        ["10/1/2025", "9:00", "12:00"],
        ["10/2/2025", "9:00", "12:00"],
      ]),
      { personId: d.cal.id, confirm: 1 },
    );
    expect(out).toMatchObject({ done: true, ready: 2, people: 1 });
    const rows = await d.db.select().from(d.s.workHistory).where(eq(d.s.workHistory.personId, d.cal.id));
    expect(rows).toHaveLength(2);
    await undoHistoryImport(form({ batch: rows[0].batch }));
    expect(await d.db.select().from(d.s.workHistory).where(eq(d.s.workHistory.personId, d.cal.id))).toEqual([]);
    expect(await d.db.select().from(d.s.workHistory).where(eq(d.s.workHistory.personId, d.ann.id))).toHaveLength(1);
  });

  it("counts imported shifts toward achievements without announcing them", async () => {
    const [a] = await d.db
      .insert(d.s.achievements)
      .values({ name: "First Steps", badge: "🎬", rule: "shifts", count: 1, period: "all_time", createdAt: "2026-11-23 12:00:00" })
      .returning();
    const { checkAchievements } = await import("@/lib/achievements");
    const before = (await d.db.select().from(d.s.notifications)).length;
    await checkAchievements({ force: true, onlyId: a.id });
    const got = await d.db.select().from(d.s.personAchievements).where(eq(d.s.personAchievements.achievementId, a.id));
    expect(got.map((g) => g.personId)).toContain(d.ann.id);
    expect((await d.db.select().from(d.s.notifications)).length).toBe(before);
  });
});
