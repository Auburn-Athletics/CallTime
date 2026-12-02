import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Jake's Dec 1 list: what Full-Time Staff can do (trainings and Office Hours - CLOCK IN only), and Staff › Employee Notes.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let data: typeof import("@/lib/data");
let time: typeof import("@/lib/time");
let clockIn: { id: number };
let training: { id: number };
let day: string;

async function make(title: string, showTypeId: number, start = "09:00", end = "11:00", positionId = d.camera.id) {
  const to = await redirectOf(
    actions.createEvent(form({ title, showTypeId, day, start, end, [`pos-${positionId}`]: "on", [`count-${positionId}`]: 1 })),
  );
  return Number(to.split("/").pop()!.split("?")[0]);
}

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  data = await import("@/lib/data");
  time = await import("@/lib/time");
  day = time.addDays(time.today(), 12);
  [clockIn] = await d.db.insert(d.s.showTypes).values({ name: "Office Hours - CLOCK IN", color: "teal" }).returning();
  [training] = await d.db.insert(d.s.showTypes).values({ name: "Dec1 Training", color: "teal", isTraining: true }).returning();
  await d.db.insert(d.s.schedulerShowTypes).values([
    { personId: d.sched.id, showTypeId: d.show.id },
    { personId: d.sched.id, showTypeId: clockIn.id },
    { personId: d.sched.id, showTypeId: training.id },
  ]);
  await signInAs(d.admin.id);
});

describe("Full-Time Staff shifts", () => {
  it("recognizes clock-in show types by name", async () => {
    const { isClockInType, isStaffShiftType } = await import("@/lib/positions");
    expect(isClockInType({ name: "Office Hours - CLOCK IN" })).toBe(true);
    expect(isClockInType({ name: "Digital broadcast" })).toBe(false);
    expect(isStaffShiftType({ name: "Digital broadcast" })).toBe(false);
    expect(isStaffShiftType({ name: "Lab", isTraining: true })).toBe(true);
  });

  it("add Office Hours - CLOCK IN and trainings, but not games", async () => {
    await signInAs(d.sched.id);
    expect(await make("Office Hours - CLOCK IN", clockIn.id)).toBeGreaterThan(0);
    expect(await make("Dec1 Training", training.id, "13:00", "14:00")).toBeGreaterThan(0);
    await expect(make("A Game", d.show.id)).rejects.toThrow(/trainings and Office Hours/);
  });

  it("Edit changes only Training or Clock-In shifts", async () => {
    await signInAs(d.admin.id);
    const game = await make("Dec1 Game", d.show.id, "17:00", "20:00");
    const office = await make("Office Hours - CLOCK IN", clockIn.id, "08:00", "10:00");
    const gameShift = (await data.getEvent(game))!.shifts[0].id;
    const officeShift = (await data.getEvent(office))!.shifts[0].id;
    await signInAs(d.sched.id);
    expect((await actions.bulkEditShifts({ shiftIds: [gameShift], endTime: "21:00" })).error).toMatch(/Training or Clock-In/);
    expect((await actions.bulkEditShifts({ shiftIds: [officeShift], endTime: "11:00" })).ok).toMatch(/^Changed 1 shift/);
    expect((await actions.bulkDeleteShifts({ shiftIds: [gameShift] })).error).toBeTruthy();
    await signInAs(d.admin.id);
  });

  it("publish Clock-In shifts but not games", async () => {
    await signInAs(d.admin.id);
    const game = await make("Dec1 Publish Game", d.show.id, "17:00", "20:00");
    const office = await make("Office Hours - CLOCK IN", clockIn.id, "07:00", "09:00");
    await signInAs(d.sched.id);
    const crew = (eventId: number) => actions.saveCrew(null, form({ eventId, positionId: d.camera.id, personIds: [d.ann.id], intent: "publish" }));
    expect((await crew(office))?.ok).toMatch(/^Published/);
    expect((await crew(game))?.error).toMatch(/Only administrators/);
    await signInAs(d.admin.id);
  });

  it("can't copy or import schedules", async () => {
    const tools = await import("@/app/schedule/tools-actions");
    await signInAs(d.sched.id);
    await expect(tools.copyGames({ mode: "day", from: day, to: time.addDays(day, 1), eventIds: [1], withCrew: false })).rejects.toThrow();
    const { importGames } = await import("@/app/schedule/import/actions");
    await expect(importGames({ adding: 0, problems: [], skipped: [], sample: [] }, form({}))).rejects.toThrow();
    await signInAs(d.admin.id);
  });
});

describe("Staff tab", () => {
  it("hides who is waiting for approval from Full-Time Staff", async () => {
    await d.db
      .insert(d.s.people)
      .values({ firstName: "Newbie", lastName: "Pending", email: "newbie@example.edu", type: "student", role: "employee", approved: false });
    const { staffList } = await import("@/lib/staff-list");
    expect((await staffList({ list: "pending" })).pending.length).toBeGreaterThan(0);
    const hidden = await staffList({ list: "pending" }, { hidePending: true });
    expect(hidden.pending).toHaveLength(0);
    expect(hidden.list).toBe("all");
    await expect(actions.approvePeople(form({ ids: 1 }))).resolves.toBeUndefined();
    await signInAs(d.sched.id);
    await expect(actions.approvePeople(form({ ids: 1 }))).rejects.toThrow();
    await signInAs(d.admin.id);
  });

  it("gathers every note under Employee Notes, for administrators and Full-Time Staff", async () => {
    const { allStaffNotes } = await import("@/lib/data/staff-notes");
    await actions.saveStaffNote(null, form({ personId: d.ann.id, body: "Great on camera" }));
    await actions.saveStaffNote(null, form({ personId: d.ben.id, body: "Needs a mic check" }));
    const admin = await data.getPerson(d.admin.id);
    const all = await allStaffNotes({ role: admin!.role });
    expect([...all.keys()].sort()).toEqual([d.ann.id, d.ben.id].sort());
    expect((await allStaffNotes({ role: "scheduler" })).size).toBe(2);
    expect((await allStaffNotes({ role: "employee" })).size).toBe(0);
    const { staffList } = await import("@/lib/staff-list");
    const { people, list } = await staffList({ list: "notes" }, { noteIds: new Set(all.keys()) });
    expect(list).toBe("notes");
    expect(people.map((p) => p.id).sort()).toEqual([d.ann.id, d.ben.id].sort());
  });
});
