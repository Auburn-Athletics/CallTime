import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// The additions: coverage, game import, calendar feed, link reset, and
// reminders for people still on the clock.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let data: typeof import("@/lib/data");
let time: typeof import("@/lib/time");
let day: string;
let eventId: number;

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  data = await import("@/lib/data");
  time = await import("@/lib/time");
  day = time.addDays(time.today(), 4);
  await signInAs(d.admin.id);
  const to = await redirectOf(
    actions.createEvent(
      form({
        title: "Hoops vs. Bama",
        showTypeId: d.show.id,
        day,
        start: "17:00",
        end: "21:00",
        [`pos-${d.camera.id}`]: "on",
        [`count-${d.camera.id}`]: 2,
      }),
    ),
  );
  eventId = Number(to.split("/").pop()!.split("?")[0]);
});

describe("coverage", () => {
  it("posts empty spots as open shifts and tells qualified crew", async () => {
    await actions.saveCrew(null, form({ eventId, positionId: d.camera.id, personIds: [d.ann.id], intent: "publish" }));
    await actions.postOpenShifts(form({ eventId, positionId: d.camera.id }));
    const cams = (await data.getEvent(eventId))!.shifts;
    const open = cams.filter((s) => !s.personId);
    expect(open).toHaveLength(1);
    expect(open[0].pickup).toBe(true);
    expect(open[0].publishedAt).not.toBeNull();
    // Ann is on the game already; Ben and Cal are offered it.
    expect((await data.openShiftsFor(d.ben.id, time.nowLocal())).map((o) => o.eventId)).toContain(eventId);
    expect((await data.openShiftsFor(d.ann.id, time.nowLocal())).map((o) => o.eventId)).not.toContain(eventId);
    const notes = await data.notificationsFor(d.cal.id, 5);
    expect(notes.some((n) => n.message.startsWith("Open shifts you can pick up"))).toBe(true);
  });
});

describe("calendar feed", () => {
  it("lists a person's published shifts, and stops working after a link reset", async () => {
    const { GET } = await import("@/app/my/[token]/calendar.ics/route");
    const get = (token: string) => GET(new Request(`https://crew.example/my/${token}/calendar.ics`), { params: Promise.resolve({ token }) });
    const res = await get(d.ann.scheduleToken);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    const ics = await res.text();
    expect(ics).toContain("SUMMARY:Hoops vs. Bama · Camera");
    expect(ics).toContain("UID:shift-");

    await actions.resetScheduleLink(form({ id: d.ann.id }));
    expect((await get(d.ann.scheduleToken)).status).toBe(404);
    const [ann] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.ann.id));
    expect(ann.scheduleToken).toMatch(/^[0-9a-f]{32}$/);
    expect(ann.scheduleToken).not.toBe(d.ann.scheduleToken);
    expect((await get(ann.scheduleToken)).status).toBe(200);
  });
});

describe("game import", () => {
  it("checks a file, then adds its games with the show type's positions, once", async () => {
    const { importGames } = await import("@/app/schedule/import/actions");
    const next = time.addDays(day, 2);
    const [y, m, dd] = next.split("-");
    const csv = [
      "Date,Game,Show type,Call time,Kickoff,End,Venue",
      `${m}/${dd}/${y},Soccer vs. Ole Miss,digital broadcast,5:00 PM,6:00 PM,9:00 PM,Thompson Field`,
      `${m}/${dd}/${y},Mystery game,Radio,5:00 PM,,9:00 PM,`,
    ].join("\n");
    const file = () => new File([csv], "season.csv", { type: "text/csv" });
    const fd = (confirm: boolean) => {
      const f = new FormData();
      f.set("file", file());
      if (confirm) f.set("confirm", "1");
      return f;
    };
    const check = await importGames(null, fd(false));
    expect(check).toMatchObject({ adding: 1 });
    expect(check?.done).toBeUndefined();
    expect(check!.problems.map((p) => p.message)).toEqual(['There\'s no show type called "Radio".']);
    expect(check!.sample[0]).toMatchObject({ title: "Soccer vs. Ole Miss", spots: 3 });

    expect(await importGames(null, fd(true))).toMatchObject({ adding: 1, done: true });
    const [game] = (await data.listEvents(next, time.addDays(next, 1))).filter((e) => e.title === "Soccer vs. Ole Miss");
    // Call 3 hours before the start: the digital broadcast Call Time Rule (Jake, 2026-11-24).
    expect(game).toMatchObject({ callTime: `${next} 15:00:00`, startsAt: `${next} 18:00:00`, venue: "Thompson Field" });
    expect(game.shifts.map((s) => s.positionName).sort()).toEqual(["Camera", "Camera", "Director"]);

    const again = await importGames(null, fd(false));
    expect(again).toMatchObject({ adding: 0 });
    expect(again!.skipped.map((s) => s.message)).toEqual(["Already on the schedule."]);
  });

  it("only lets schedulers import their own show types", async () => {
    const { importGames } = await import("@/app/schedule/import/actions");
    await signInAs(d.sched.id);
    const f = new FormData();
    f.set("file", new File(["Date,Game,Show type,Call time,End\n1/1/2027,X,Digital broadcast,5 PM,9 PM"], "x.csv"));
    expect((await importGames(null, f))?.error).toBe("You don't schedule games for any show type.");
    await signInAs(d.admin.id);
  });
});

describe("still on the clock", () => {
  it("reminds someone once, half an hour after their shift ends", async () => {
    const { sendClockOutReminders } = await import("@/lib/reminders");
    const [shift] = (await data.getEvent(eventId))!.shifts.filter((s) => s.personId === d.ann.id);
    await d.db.insert(d.s.timePunches).values({ personId: d.ann.id, shiftId: shift.id, clockIn: shift.startsAt, source: "self" });
    expect(await sendClockOutReminders(time.addMinutes(shift.endsAt, 20))).toBe(0);
    expect(await sendClockOutReminders(time.addMinutes(shift.endsAt, 31))).toBe(1);
    expect(await sendClockOutReminders(time.addMinutes(shift.endsAt, 90))).toBe(0);
    const [note] = await data.notificationsFor(d.ann.id, 1);
    expect(note.message).toContain("You're still clocked in");
  });
});

describe("backup clock-out", () => {
  it("clocks someone out at their shift's end an hour after it ends, unless turned off", async () => {
    const { sendBackupClockOuts } = await import("@/lib/reminders");
    const { eq, and } = await import("drizzle-orm");
    const [shift] = (await data.getEvent(eventId))!.shifts.filter((s) => s.personId === d.ann.id);
    const open = () =>
      d.db
        .select()
        .from(d.s.timePunches)
        .where(and(eq(d.s.timePunches.personId, d.ann.id), eq(d.s.timePunches.shiftId, shift.id)));
    expect((await open()).filter((p) => !p.clockOut)).toHaveLength(1); // from the reminder test
    await d.db.insert(d.s.appSettings).values({ key: "backupClockOutMinutes", value: "off" });
    expect(await sendBackupClockOuts(time.addMinutes(shift.endsAt, 120))).toBe(0);
    // Without the setting it's 1 hour (Jake, 2026-10-16).
    await d.db.delete(d.s.appSettings).where(eq(d.s.appSettings.key, "backupClockOutMinutes"));
    expect(await sendBackupClockOuts(time.addMinutes(shift.endsAt, 59))).toBe(0);
    expect(await sendBackupClockOuts(time.addMinutes(shift.endsAt, 61))).toBe(1);
    const [punch] = await open();
    expect(punch.clockOut).toBe(shift.endsAt);
    expect(punch.notes).toMatch(/Auto clocked out at the end of the shift/);
    expect(await sendBackupClockOuts(time.addMinutes(shift.endsAt, 90))).toBe(0);
  });
});

describe("pay period own units", () => {
  it("gives a show type with its own units separate Unit and Adjusted Unit columns", async () => {
    const { periodTotals } = await import("@/app/payroll/pay-period/totals");
    const [wep] = await d.db.insert(d.s.showTypes).values({ name: "WEP-AV", color: "teal", ownUnits: true }).returning();
    // WEP-AV pays its own rate (Jake, 2026-10-19); $12.50 here like the others.
    await d.db.update(d.s.positions).set({ wepAvRateCents: 1250 });
    await d.db.update(d.s.personPositions).set({ wepAvRateCents: 1250 });
    const work = async (showTypeId: number, day: string, hours: number) => {
      const [e] = await d.db
        .insert(d.s.events)
        .values({ title: `Work ${day}`, showTypeId, callTime: `${day} 09:00:00`, startsAt: `${day} 09:00:00`, endsAt: `${day} 17:00:00` })
        .returning();
      const end = `${day} ${String(9 + hours).padStart(2, "0")}:00:00`;
      const [s] = await d.db
        .insert(d.s.shifts)
        .values({
          eventId: e.id,
          positionId: d.camera.id,
          personId: d.ann.id,
          status: "confirmed",
          startsAt: `${day} 09:00:00`,
          endsAt: end,
          publishedAt: `${day} 08:00:00`,
        })
        .returning();
      await d.db
        .insert(d.s.timePunches)
        .values({ personId: d.ann.id, shiftId: s.id, clockIn: `${day} 09:00:00`, clockOut: end, approvedAt: `${day} 18:00:00` });
    };
    await work(wep.id, "2025-03-03", 2); // 2 h × $12.50 = $25 → 1 unit
    await work(d.show.id, "2025-03-04", 3); // 3 h × $12.50 = $37.50 → 1.5 units
    await work(d.show.id, "2025-03-05", 1); // $12.50 more → 2 units in all
    await work(wep.id, "2025-03-06", 1); // $12.50 → WEP-AV 1.5 units
    const { rows, totals, ownTypes } = await periodTotals("2025-03-01", "2025-03-15");
    expect(ownTypes).toEqual(["WEP-AV"]);
    const ann = rows.find((r) => r.personId === d.ann.id)!;
    expect(ann.totalCents).toBe(5000);
    expect(ann.units).toBe(2);
    expect(ann.adjustedUnits).toBe(2);
    expect(ann.own["WEP-AV"]).toMatchObject({ hours: 3, pay: 3750, units: 1.5, adjustedUnits: 1.5 });
    expect(totals.own["WEP-AV"].units).toBe(1.5);
    // Pay codes (from the old Kronos tab): units by code, WEP-AV kept apart.
    expect(Object.values(ann.codes).reduce((a, b) => a + b, 0)).toBeCloseTo(3.5);
    expect(Object.keys(ann.codes).length).toBe(2);
  });
});

describe("change show type", () => {
  it("moves a published game to another show type and keeps its crew", async () => {
    const picker = await import("@/app/schedule/picker-actions");
    const [other] = await d.db.insert(d.s.showTypes).values({ name: "Linear broadcast", color: "blue" }).returning();
    const before = (await data.getEvent(eventId))!;
    const r = await picker.changeShowType(eventId, other.id);
    expect(r.ok).toContain("Linear broadcast");
    const after = (await data.getEvent(eventId))!;
    expect(after.showTypeId).toBe(other.id);
    expect(after.shifts.map((s) => s.personId)).toEqual(before.shifts.map((s) => s.personId));
    await picker.changeShowType(eventId, d.show.id);
  });
});
