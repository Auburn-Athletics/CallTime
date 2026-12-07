import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Jake's Nov 27 list: swaps reach admin approval, schedulers' limits, the inbox, Time Clock hours, past games.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let data: typeof import("@/lib/data");
let time: typeof import("@/lib/time");

async function game(title: string, day: string, start: string, end: string, showTypeId = d.show.id) {
  const to = await redirectOf(
    actions.createEvent(form({ title, showTypeId, day, start, end, [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: 1 })),
  );
  expect(to).toMatch(/\?saved=draft$/);
  return Number(to.split("/").pop()!.split("?")[0]);
}
const crew = (eventId: number, personIds: number[]) =>
  actions.saveCrew(null, form({ eventId, positionId: d.camera.id, personIds, intent: "publish" }));

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  data = await import("@/lib/data");
  time = await import("@/lib/time");
  await signInAs(d.admin.id);
});

describe("shift swaps", () => {
  it("waits for admin approval after an accept, shows in Requests and the Activity log", async () => {
    const one = await game("Nov27 Swap One", time.addDays(time.today(), 10), "17:00", "20:00");
    const two = await game("Nov27 Swap Two", time.addDays(time.today(), 11), "17:00", "20:00");
    await crew(one, [d.ann.id]);
    await crew(two, [d.ben.id]);
    const annShift = (await data.getEvent(one))!.shifts[0].id;
    const benShift = (await data.getEvent(two))!.shifts[0].id;
    const swaps = await import("@/app/swap-actions");
    const { openSwaps } = await import("@/lib/swaps");

    await signInAs(d.ann.id);
    await swaps.requestSwap(null, form({ shiftId: annShift, withShiftId: benShift }));
    const [swap] = await openSwaps({ personId: d.ben.id });
    await signInAs(d.ben.id);
    expect((await swaps.answerSwap(null, form({ id: swap.id, answer: "accept" })))?.ok).toMatch(/admin/i);

    await signInAs(d.admin.id);
    const pending = (await data.adminRequests(time.nowLocal())).swaps;
    expect(pending.map((s) => s.id)).toEqual([swap.id]);
    expect(pending[0].problem).toBeNull();
    const { listAudit } = await import("@/lib/audit");
    const log = await listAudit({ q: "swap" });
    expect(log.some((r) => /admin approval/i.test(r.summary))).toBe(true);
    // Ann is told it's waiting.
    const notes = await data.notificationsFor(d.ann.id, 10);
    expect(notes.some((n) => /approval/i.test(n.message))).toBe(true);
  });
});

describe("schedulers", () => {
  it("delete only the trainings they oversee", async () => {
    const [training] = await d.db.insert(d.s.showTypes).values({ name: "Nov27 Training", color: "teal", isTraining: true }).returning();
    await d.db.insert(d.s.schedulerShowTypes).values([
      { personId: d.sched.id, showTypeId: d.show.id },
      { personId: d.sched.id, showTypeId: training.id },
    ]);
    const day = time.addDays(time.today(), 15);
    const g = await game("Nov27 Game", day, "17:00", "20:00");
    const t = await game("Nov27 Session", day, "09:00", "10:00", training.id);
    await signInAs(d.sched.id);
    await expect(actions.deleteEvent(form({ id: g }))).rejects.toThrow(/trainings and clock-in shifts you oversee/);
    expect(await data.getEvent(g)).toBeTruthy();
    await actions.deleteEvent(form({ id: t })).catch(() => undefined);
    expect(await data.getEvent(t)).toBeFalsy();
    await signInAs(d.admin.id);
  });
});

describe("notifications inbox", () => {
  it("counts unread and marks them read", async () => {
    const { notify } = await import("@/lib/notify");
    await notify(d.cal.id, "changed", { subject: "Hello", text: "Test" });
    expect(await data.unreadNotifications(d.cal.id)).toBeGreaterThan(0);
    await data.markNotificationsRead(d.cal.id, time.nowLocal());
    expect(await data.unreadNotifications(d.cal.id)).toBe(0);
  });
});

describe("Time Clock hours", () => {
  it("read as h:mm like the timer", async () => {
    const { hoursMinutesText } = await import("@/lib/duration");
    expect(hoursMinutesText(1.2664 * 60)).toBe("1:16");
    expect(hoursMinutesText(0.5 * 60)).toBe("0:30");
  });
});

describe("Check Schedule", () => {
  it("leaves out games that already happened", async () => {
    const yesterday = time.addDays(time.today(), -1);
    await game("Nov27 Past Game", yesterday, "17:00", "20:00");
    const { checkSchedule } = await import("@/lib/schedule-check");
    const { issues } = await checkSchedule(yesterday, time.today());
    expect(issues.some((i) => i.text.includes("Nov27 Past Game"))).toBe(false);
  });
});
