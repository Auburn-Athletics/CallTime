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
  eventId = Number(to.split("/").pop());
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
    expect(game).toMatchObject({ callTime: `${next} 17:00:00`, startsAt: `${next} 18:00:00`, venue: "Thompson Field" });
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
