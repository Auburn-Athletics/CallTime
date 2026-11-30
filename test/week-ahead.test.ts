import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// "The Week Ahead" Monday email (Jake, 2026-10-21).

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let wa: typeof import("@/lib/week-ahead");
let time: typeof import("@/lib/time");
let monday: string;

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  wa = await import("@/lib/week-ahead");
  time = await import("@/lib/time");
  const t = time.today();
  const dow = new Date(`${t}T00:00:00Z`).getUTCDay();
  monday = time.addDays(t, ((8 - dow) % 7) + 7); // a Monday at least a week out
});

describe("when it goes out", () => {
  it("follows each administrator's choice", () => {
    expect(wa.isDue("off", "2026-11-02", null)).toBe(false);
    expect(wa.isDue("weekly", "2026-11-09", "2026-11-02")).toBe(true);
    expect(wa.isDue("weekly", "2026-11-09", "2026-11-09")).toBe(false);
    expect(wa.isDue("biweekly", "2026-11-09", "2026-11-02")).toBe(false);
    expect(wa.isDue("biweekly", "2026-11-16", "2026-11-02")).toBe(true);
    expect(wa.isDue("monthly", "2026-11-02", "2026-10-05")).toBe(true);
    expect(wa.isDue("monthly", "2026-11-09", "2026-11-02")).toBe(false);
    expect(wa.daysCovered("weekly", "2026-11-02")).toBe(7);
    expect(wa.daysCovered("biweekly", "2026-11-02")).toBe(14);
    expect(wa.daysCovered("monthly", "2026-11-02")).toBe(35); // to Monday, Dec 7
  });
});

describe("what's in it", () => {
  it("lists hour limits, open released shifts, leave, trainings and events", async () => {
    await signInAs(d.admin.id);
    const { eq } = await import("drizzle-orm");
    const [training] = await d.db.insert(d.s.showTypes).values({ name: "Replay Training", color: "teal", isTraining: true }).returning();
    await d.db.insert(d.s.showTypePositions).values({ showTypeId: training.id, positionId: d.camera.id, count: 1 });
    const make = async (title: string, showTypeId: number, day: string, start: string, end: string, n = 2) =>
      Number(
        (
          await redirectOf(
            actions.createEvent(form({ title, showTypeId, day, start, end, [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: n })),
          )
        )
          .split("/")
          .pop()!
          .split("?")[0],
      );
    const game = await make("Soccer vs. Tech", d.show.id, time.addDays(monday, 1), "17:00", "20:00");
    await make("Replay Training", training.id, time.addDays(monday, 2), "09:00", "11:00", 1);
    await actions.saveCrew(null, form({ eventId: game, positionId: d.camera.id, personIds: [d.ann.id, d.ben.id], intent: "publish" }));
    // Ben has a 4-hour limit, so 3 hours is close.
    await d.db.update(d.s.people).set({ weeklyHourLimit: 4 }).where(eq(d.s.people.id, d.ben.id));
    await d.db.insert(d.s.leaveRequests).values({
      personId: d.cal.id,
      startDay: time.addDays(monday, 3),
      endDay: time.addDays(monday, 4),
      notes: "Conference",
      status: "approved",
      createdAt: time.nowLocal(),
    });
    const { getEvent } = await import("@/lib/data");
    const annShift = (await getEvent(game))!.shifts.find((s) => s.personId === d.ann.id)!.id;
    await signInAs(d.ann.id);
    expect((await actions.releaseShift(null, form({ shiftId: annShift, note: "Exam", sendTo: [d.cal.id] })))?.ok).toBeTruthy();

    const email = await wa.buildWeekAhead(monday, 7, "https://calltime.example");
    expect(email.subject).toBe("The Week Ahead");
    expect(email.counts).toMatchObject({ events: 1, trainings: 1, released: 1, leave: 1, close: 1 });
    expect(email.text).toMatch(/CLOSE TO THEIR HOUR LIMIT[^\n]*\n- Ben Tester \| 3 hrs \| 4 hrs/);
    expect(email.text).toMatch(/RELEASED SHIFTS STILL OPEN\n- Soccer vs. Tech, Camera \|[^\n]*\| Ann Tester/);
    expect(email.text).toMatch(/ON LEAVE\n- Cal Tester \|[^\n]*\| Conference/);
    expect(email.text).toMatch(/TRAININGS\n- Replay Training · Camera \|/);
    expect(email.text).toMatch(/SCHEDULE OF EVENTS\n- Soccer vs. Tech · Digital broadcast \|[^\n]*\| 2 of 2 filled/);
    expect(email.html).toContain("Open the Schedule");
    // A week later, none of it.
    expect((await wa.buildWeekAhead(time.addDays(monday, 7), 7)).counts).toMatchObject({ events: 0, trainings: 0, leave: 0 });
  });

  it("goes out Mondays from 7 AM, once, and not to an administrator who turned it off", async () => {
    const { inArray } = await import("drizzle-orm");
    const sent = () =>
      d.db
        .select()
        .from(d.s.appSettings)
        .where(inArray(d.s.appSettings.key, [`weekAheadSent:${d.admin.id}`]));
    await wa.sendWeekAhead(`${time.addDays(monday, 1)} 08:00:00`); // a Tuesday
    await wa.sendWeekAhead(`${monday} 06:55:00`); // too early
    expect(await sent()).toEqual([]);
    await Promise.all([wa.sendWeekAhead(`${monday} 07:05:00`), wa.sendWeekAhead(`${monday} 07:05:00`)]);
    expect((await sent())[0]?.value).toBe(monday);
    await wa.setWeekAheadChoice(d.admin.id, "off");
    expect(await wa.weekAheadChoice(d.admin.id)).toBe("off");
    await wa.sendWeekAhead(`${time.addDays(monday, 7)} 07:05:00`);
    expect((await sent())[0]?.value).toBe(monday);
  });
});
