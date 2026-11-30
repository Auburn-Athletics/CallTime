import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// The scheduling flows end to end, through the same server actions the pages use.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let tools: typeof import("@/app/schedule/tools-actions");
let data: typeof import("@/lib/data");
let time: typeof import("@/lib/time");
let audit: typeof import("@/lib/audit");
let day: string;
let eventId: number;

const shiftsOf = async (id: number) => (await data.getEvent(id))!.shifts;
/** Runs a crew member's action signed in as them (a My schedule link alone only views, 2026-11-18), then back as the admin. */
async function as<T>(personId: number, run: () => Promise<T>) {
  await signInAs(personId);
  try {
    return await run();
  } finally {
    await signInAs(d.admin.id);
  }
}
const notesFor = async (personId: number) => (await data.notificationsFor(personId, 20)).map((n) => n.message).join("\n---\n");

async function newGame(title: string, on: string, cameras = 2) {
  const to = await redirectOf(
    actions.createEvent(
      form({
        title,
        showTypeId: d.show.id,
        day: on,
        start: "17:00",
        onAir: "18:00",
        end: "21:00",
        [`pos-${d.camera.id}`]: "on",
        [`count-${d.camera.id}`]: cameras,
        [`pos-${d.director.id}`]: "on",
        [`count-${d.director.id}`]: 1,
      }),
    ),
  );
  return Number(to.split("/").pop()!.split("?")[0]);
}

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  tools = await import("@/app/schedule/tools-actions");
  data = await import("@/lib/data");
  time = await import("@/lib/time");
  audit = await import("@/lib/audit");
  day = time.addDays(time.today(), 3);
  await signInAs(d.admin.id);
});

describe("scheduling", () => {
  it("creates a game with the picked positions", async () => {
    eventId = await newGame("Volleyball vs. LSU", day);
    const shifts = await shiftsOf(eventId);
    expect(shifts).toHaveLength(3);
    // The Call Time Rules call a digital broadcast crew 3 hours before on air (Jake, 2026-11-24).
    expect(shifts.every((s) => s.startsAt === `${day} 15:00:00` && s.endsAt === `${day} 21:00:00`)).toBe(true);
  });

  it("puts crew on a position and publishes it, telling them", async () => {
    const r = await actions.saveCrew(null, form({ eventId, positionId: d.camera.id, personIds: [d.ann.id, d.ben.id], intent: "publish" }));
    expect(r.ok).toMatch(/Published/);
    const cams = (await shiftsOf(eventId)).filter((s) => s.positionId === d.camera.id);
    expect(cams.map((s) => s.personId).sort()).toEqual([d.ann.id, d.ben.id].sort());
    expect(cams.every((s) => s.publishedAt && s.status === "confirmed")).toBe(true);
    expect(await notesFor(d.ann.id)).toContain("You're on the schedule: Volleyball vs. LSU");
  });

  it("offers only qualified, free people", async () => {
    const event = (await data.getEvent(eventId))!;
    const eligible = await data.eligibleByPosition(event);
    expect(eligible[d.camera.id].map((p) => p.id).sort()).toEqual([d.ann.id, d.ben.id, d.cal.id].sort());
    expect(eligible[d.director.id]).toEqual([]);
  });

  it("moves the position's times from the picker", async () => {
    const r = await actions.saveCrew(
      null,
      form({ eventId, positionId: d.camera.id, personIds: [d.ann.id, d.ben.id], callAt: "16:30", endAt: "21:30", intent: "update" }),
    );
    expect(r.ok).toMatch(/Updated/);
    const cams = (await shiftsOf(eventId)).filter((s) => s.positionId === d.camera.id);
    expect(cams.every((s) => s.startsAt === `${day} 16:30:00` && s.endsAt === `${day} 21:30:00` && !s.publishedAt)).toBe(true);
    await actions.saveCrew(null, form({ eventId, positionId: d.camera.id, personIds: [d.ann.id, d.ben.id], intent: "publish" }));
  });
});

describe("releasing and picking up shifts", () => {
  it("lets crew release a shift, telling coworkers who could take it", async () => {
    const shift = (await shiftsOf(eventId)).find((s) => s.personId === d.ann.id)!;
    // The release box lists who can work it; Ben is already on the game, so he isn't one of them.
    const listed = await as(d.ann.id, () => actions.releaseCandidates(shift.id, d.ann.scheduleToken));
    expect(listed.people?.map((p) => p.id)).toEqual([d.cal.id]);
    const unpicked = await as(d.ann.id, () => actions.releaseShift(null, form({ token: d.ann.scheduleToken, shiftId: shift.id, note: "Exam" })));
    expect(unpicked?.error).toMatch(/at least one person/);
    // Only checked people who can still work it are sent the shift.
    const r = await as(d.ann.id, () =>
      actions.releaseShift(null, form({ token: d.ann.scheduleToken, shiftId: shift.id, note: "Exam", sendTo: [d.cal.id, d.ben.id] })),
    );
    expect(r?.ok).toMatch(/released and was sent to Cal/);
    expect((await shiftsOf(eventId)).find((s) => s.id === shift.id)!.releasedTo).toEqual([d.cal.id]);
    expect(await notesFor(d.cal.id)).toContain("Shift available: Volleyball vs. LSU");
    // Ben is already on the game, so he isn't offered it.
    expect((await data.openShiftsFor(d.ben.id, time.nowLocal())).some((o) => o.shiftId === shift.id)).toBe(false);
    expect((await data.openShiftsFor(d.cal.id, time.nowLocal())).some((o) => o.shiftId === shift.id && o.released)).toBe(true);
    // The Released Shift Board never shows someone their own release.
    expect((await data.openShiftsFor(d.ann.id, time.nowLocal())).some((o) => o.shiftId === shift.id)).toBe(false);
  });

  it("sends a pickup request an administrator approves, then blocks the releaser's time", async () => {
    const shift = (await shiftsOf(eventId)).find((s) => s.personId === d.ann.id)!;
    const r = await as(d.cal.id, () => actions.pickUpShift(null, form({ token: d.cal.scheduleToken, released: "1", shiftId: shift.id })));
    expect(r?.ok).toMatch(/Request sent/);
    expect((await shiftsOf(eventId)).find((s) => s.id === shift.id)!.personId).toBe(d.ann.id);
    expect((await data.openShiftsFor(d.cal.id, time.nowLocal())).find((o) => o.shiftId === shift.id)?.requested).toBe(true);
    // Ben is on the game already, so he can't ask for it.
    expect(
      (await as(d.ben.id, () => actions.pickUpShift(null, form({ token: d.ben.scheduleToken, released: "1", shiftId: shift.id }))))?.error,
    ).toBeTruthy();

    const { releases } = await data.adminRequests(time.nowLocal());
    const release = releases.find((x) => x.shiftId === shift.id)!;
    expect(release.by.id).toBe(d.ann.id);
    expect(release.requests.map((q) => q.person.id)).toEqual([d.cal.id]);
    const ok = await actions.approvePickup(null, form({ id: release.requests[0].id }));
    expect(ok?.ok).toMatch(/Approved/);
    const after = (await shiftsOf(eventId)).find((s) => s.id === shift.id)!;
    expect(after.personId).toBe(d.cal.id);
    expect(after.releasedAt).toBeNull();
    const slots = await d.db.select().from(d.s.availabilitySlots).where(eq(d.s.availabilitySlots.personId, d.ann.id));
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({ startDay: day, startTime: "16:30", endTime: "21:30" });
    expect(await notesFor(d.ann.id)).toContain("Your released shift was picked up");
    expect(await notesFor(d.cal.id)).toContain("Shift pickup approved");
    expect((await actions.approvePickup(null, form({ id: release.requests[0].id })))?.error).toBeTruthy();
    expect((await data.adminRequests(time.nowLocal())).releases.some((x) => x.shiftId === shift.id)).toBe(false);
  });

  it("lets crew take back a released shift before anyone picks it up", async () => {
    const shift = (await shiftsOf(eventId)).find((s) => s.personId === d.ben.id)!;
    expect((await as(d.ben.id, () => actions.releaseShift(null, form({ token: d.ben.scheduleToken, shiftId: shift.id }))))?.error).toMatch(/reason/);
    expect((await as(d.ben.id, () => actions.releaseShift(null, form({ token: d.ben.scheduleToken, shiftId: shift.id, note: "Sick" }))))?.ok).toMatch(
      /released/,
    );
    expect((await as(d.ben.id, () => actions.takeBackShift(null, form({ token: d.ben.scheduleToken, shiftId: shift.id }))))?.ok).toMatch(
      /took the shift back/,
    );
    const after = (await shiftsOf(eventId)).find((s) => s.id === shift.id)!;
    expect(after.personId).toBe(d.ben.id);
    expect(after.releasedAt).toBeNull();
  });

  it("keeps every step in Shift History", async () => {
    const picker = await import("@/app/schedule/picker-actions");
    const { entries } = await picker.loadShiftHistory(eventId, d.camera.id);
    const text = entries!.map((e) => `${e.text}${e.note ? ` "${e.note}"` : ""}`).join("\n");
    expect(text).toContain("Shift created");
    expect(text).toContain("Ann Tester added to the shift");
    expect(text).toContain("Published to Ann Tester");
    expect(text).toContain("Ann Tester released the shift");
    expect(text).toContain("Cal Tester asked to pick up the shift (approved)");
    expect(text).toContain("Cal Tester picked up the shift from Ann Tester");
    expect(text).toContain('Ben Tester released the shift "Sick"');
    expect(text).toContain("Ben Tester took the shift back");
    expect(entries!.find((e) => e.text === "Ann Tester added to the shift")?.by).toBe("Ada Tester");
  });

  it("posts open shifts that qualified crew ask for, one spot each once approved", async () => {
    const next = await newGame("Soccer vs. UGA", time.addDays(day, 1), 1);
    const r = await actions.saveCrew(null, form({ eventId: next, positionId: d.camera.id, personIds: [d.ann.id], openShifts: 2, intent: "publish" }));
    expect(r.ok).toMatch(/Published/);
    expect(await notesFor(d.ben.id)).toContain("Open shifts you can pick up");
    const first = await as(d.ben.id, () => actions.pickUpShift(null, form({ token: d.ben.scheduleToken, eventId: next, positionId: d.camera.id })));
    const second = await as(d.cal.id, () => actions.pickUpShift(null, form({ token: d.cal.scheduleToken, eventId: next, positionId: d.camera.id })));
    expect(first?.ok).toMatch(/Request sent/);
    expect(second?.ok).toMatch(/Request sent/);
    const { open } = await data.adminRequests(time.nowLocal());
    const asks = open.filter((q) => q.eventId === next);
    expect(asks.map((q) => q.person.id).sort()).toEqual([d.ben.id, d.cal.id].sort());
    expect(asks[0].spots).toBe(2);
    const ben = asks.find((q) => q.person.id === d.ben.id)!;
    const cal = asks.find((q) => q.person.id === d.cal.id)!;
    expect((await actions.approvePickup(null, form({ id: ben.id })))?.ok).toMatch(/Approved/);
    expect((await actions.declinePickup(null, form({ id: cal.id })))?.ok).toMatch(/declined/);
    expect(await notesFor(d.cal.id)).toContain("wasn't approved");
    expect((await data.openShiftsFor(d.cal.id, time.nowLocal())).find((o) => o.eventId === next)?.requested).toBe(false);
    expect((await data.adminRequests(time.nowLocal())).open.some((q) => q.eventId === next)).toBe(false);
    // Cal asks again and is approved for the last spot.
    await as(d.cal.id, () => actions.pickUpShift(null, form({ token: d.cal.scheduleToken, eventId: next, positionId: d.camera.id })));
    const again = (await data.adminRequests(time.nowLocal())).open.find((q) => q.eventId === next)!;
    expect((await actions.approvePickup(null, form({ id: again.id })))?.ok).toMatch(/Approved/);
    const cams = (await shiftsOf(next)).filter((s) => s.positionId === d.camera.id);
    expect(cams.map((s) => s.personId).sort()).toEqual([d.ann.id, d.ben.id, d.cal.id].sort());
  });

  it("tells someone taken off a published shift", async () => {
    await actions.saveCrew(null, form({ eventId, positionId: d.camera.id, personIds: [d.cal.id], intent: "update" }));
    expect(await notesFor(d.ben.id)).toContain("You're no longer on Volleyball vs. LSU, Camera");
    const cams = (await shiftsOf(eventId)).filter((s) => s.positionId === d.camera.id);
    expect(cams.map((s) => s.personId).filter(Boolean)).toEqual([d.cal.id]);
  });
});

describe("released shifts report", () => {
  it("counts each person's releases with their reason and how each ended", async () => {
    const rows = await data.releaseHistory();
    const ann = rows.find((r) => r.personId === d.ann.id)!;
    expect(ann.releases).toHaveLength(1);
    expect(ann.releases[0]).toMatchObject({ note: "Exam", outcome: "picked_up", pickedUpBy: "Cal Tester" });
    expect(ann.pickedUp).toBe(1);
    const ben = rows.find((r) => r.personId === d.ben.id)!;
    expect(ben.releases[0]).toMatchObject({ note: "Sick", outcome: "taken_back" });
    expect(ben.takenBack).toBe(1);
  });
});

describe("schedule tools", () => {
  it("copies a day with its crew, leaving spots open for anyone not free", async () => {
    const r = await tools.copyGames({ mode: "day", from: day, to: time.addDays(day, 7), eventIds: [eventId], withCrew: true });
    expect(r.games).toBe(1);
    const [copy] = await data.listEvents(time.addDays(day, 7), time.addDays(day, 8));
    expect(copy.title).toBe("Volleyball vs. LSU");
    expect(copy.shifts.filter((s) => s.personId).map((s) => s.personId)).toEqual([d.cal.id]);
    expect(copy.shifts.every((s) => !s.publishedAt)).toBe(true);
  });
});

describe("activity log", () => {
  it("records who changed the game", async () => {
    const entries = await audit.listAudit({ eventIds: [eventId] });
    const actions = entries.map((e) => e.action);
    for (const a of ["game.created", "crew.saved", "schedule.published", "shift.released", "shift.picked_up", "shift.taken_back"])
      expect(actions).toContain(a);
    const pickup = entries.find((e) => e.action === "shift.picked_up")!;
    expect(pickup.summary).toContain("Cal Tester picking up Ann Tester's released shift");
    expect(actions).toContain("shift.pickup_requested");
  });
});

describe("time clock", () => {
  it("keeps one open clock-in when two taps land at once", async () => {
    await signInAs(d.sched.id);
    const tap = () => actions.clockIn(null, form({ positionId: d.office.id, anytime: "1" }));
    const results = await Promise.all([tap(), tap(), tap()]);
    expect(results.filter((r) => r?.ok)).toHaveLength(1);
    expect(results.filter((r) => r?.error === "You're already clocked in.")).toHaveLength(2);
    const open = await d.db
      .select()
      .from(d.s.timePunches)
      .where(and(eq(d.s.timePunches.personId, d.sched.id), isNull(d.s.timePunches.clockOut)));
    expect(open).toHaveLength(1);
    // A clock-out note is required (Jake, 2026-10-16), and it's kept on the time sheet.
    expect((await actions.clockOut(null, form({ note: "  " })))?.error).toMatch(/Add a note/);
    expect((await actions.clockOut(null, form({ note: "Office hours, front desk" })))?.ok).toMatch(/clocked out/);
    const [done] = await d.db.select().from(d.s.timePunches).where(eq(d.s.timePunches.id, open[0].id));
    expect(done.notes).toBe("Office hours, front desk");
    expect((await actions.clockOut(null, form({ note: "Again" })))?.error).toBe("You're not clocked in.");
    await signInAs(d.admin.id);
  });
});

describe("auto clock-out", () => {
  it("clocks someone out once they're farther than the set distance from every place", async () => {
    const office = { id: "1", name: "Office", address: "Auburn", lat: 32.6025, lng: -85.4897 };
    await d.db.insert(d.s.appSettings).values([
      { key: "workPlaces", value: JSON.stringify([office]) },
      { key: "autoClockOutMiles", value: "1" },
    ]);
    await signInAs(d.sched.id);
    // Location is only checked for someone who agreed (security review, 2026-11-18).
    await actions.setLocationConsent(true);
    expect((await actions.clockIn(null, form({ positionId: d.office.id, anytime: "1" })))?.ok).toBeTruthy();
    // Half a mile away: still on the clock. Montgomery, about 50 miles: clocked out.
    expect(await actions.reportLocation(32.6097, -85.4897, 20)).toBeNull();
    expect(await actions.reportLocation(32.6099, -85.4808 + 0.2, 20000)).toBeNull(); // too rough a reading to be sure
    const r = await actions.reportLocation(32.3668, -86.3, 30);
    expect(r?.clockedOut).toMatch(/clocked out automatically.*miles from Office/);
    const [punch] = await d.db
      .select()
      .from(d.s.timePunches)
      .where(eq(d.s.timePunches.personId, d.sched.id))
      .orderBy(desc(d.s.timePunches.id))
      .limit(1);
    expect(punch.clockOut).not.toBeNull();
    expect(punch.notes).toMatch(/Auto clocked out: \d+(\.\d)? miles from Office/);
    await d.db.delete(d.s.appSettings).where(inArray(d.s.appSettings.key, ["workPlaces", "autoClockOutMiles"]));
    await signInAs(d.admin.id);
  });
});

describe("sign-in", () => {
  it("finds staff by email in any capitals and stops guessing at five tries", async () => {
    process.env.SIGN_IN_TEST_CODES = "1";
    const sent = await actions.requestSignInCode(null, form({ email: "ANN@Example.edu" }));
    expect(sent?.testCode).toMatch(/^\d{6}$/);
    const wrong = sent!.testCode === "000000" ? "111111" : "000000";
    const tries = await Promise.all(Array.from({ length: 8 }, () => actions.verifySignInCode(null, form({ email: "ann@example.edu", code: wrong }))));
    expect(tries.every((t) => t?.error)).toBe(true);
    const late = await actions.verifySignInCode(null, form({ email: "ann@example.edu", code: sent!.testCode! }));
    expect(late?.error).toMatch(/Too many tries|expired/);

    const fresh = await actions.requestSignInCode(null, form({ email: "ben@example.edu" }));
    expect(await redirectOf(actions.verifySignInCode(null, form({ email: "Ben@example.edu", code: fresh!.testCode! })))).toMatch(
      /^\/set-password\?next=%2Fwelcome/,
    );
    delete process.env.SIGN_IN_TEST_CODES;
    await signInAs(d.admin.id);
  });
});

describe("late availability", () => {
  it("lists people who added or changed availability after the due date", async () => {
    const t = d.s.availabilitySlots;
    await d.db.insert(t).values([
      { personId: d.ann.id, startDay: "2026-11-02", notes: "on time", createdAt: "2026-10-10 23:59:00" },
      { personId: d.ben.id, startDay: "2026-11-03", notes: "late", createdAt: "2026-10-12 08:00:00" },
      { personId: d.cal.id, startDay: "2026-11-04", notes: "edited", createdAt: "2026-10-09 08:00:00", updatedAt: "2026-10-13 09:30:00" },
      { personId: d.ann.id, startDay: "2026-11-05", notes: "Released shift: Game, Camera", createdAt: "2026-10-14 08:00:00" },
    ]);
    const rows = await data.lateAvailability("2026-10-10");
    expect(rows.map((r) => r.personId).sort()).toEqual([d.ben.id, d.cal.id].sort());
    const cal = rows.find((r) => r.personId === d.cal.id)!;
    expect(cal.entries[0]).toMatchObject({ kind: "changed", at: "2026-10-13 09:30:00" });
    expect(rows.find((r) => r.personId === d.ben.id)!.first).toBe("2026-10-12 08:00:00");
  });
});
