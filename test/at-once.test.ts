import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Many people at once (Jake, 2026-10-25): double taps, two admins approving the same request,
// everyone asking for the same shift, and the shared rate limits and error log.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let swaps: typeof import("@/app/swap-actions");
let data: typeof import("@/lib/data");
let time: typeof import("@/lib/time");

async function game(title: string, day: string, cameras: number) {
  const to = await redirectOf(
    actions.createEvent(
      form({ title, showTypeId: d.show.id, day, start: "17:00", end: "20:00", [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: cameras }),
    ),
  );
  return Number(to.split("/").pop()!.split("?")[0]);
}
const cameras = async (eventId: number) => (await data.getEvent(eventId))!.shifts.filter((s) => s.positionId === d.camera.id);
const pendingFor = async (eventId: number) =>
  d.db
    .select()
    .from(d.s.pickupRequests)
    .where(and(eq(d.s.pickupRequests.eventId, eventId), eq(d.s.pickupRequests.status, "pending")));

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  swaps = await import("@/app/swap-actions");
  data = await import("@/lib/data");
  time = await import("@/lib/time");
  await signInAs(d.admin.id);
});

describe("everyone at once", () => {
  it("files a pickup request once when the button is tapped three times", async () => {
    const id = await game("Double Tap", time.addDays(time.today(), 5), 1);
    await actions.saveCrew(null, form({ eventId: id, positionId: d.camera.id, personIds: [], openShifts: 1, intent: "publish" }));
    // From Ben's My schedule page, signed in (a link alone only views, 2026-11-18).
    await signInAs(d.ben.id);
    const tap = () => actions.pickUpShift(null, form({ token: d.ben.scheduleToken, eventId: id, positionId: d.camera.id }));
    const results = await Promise.all([tap(), tap(), tap()]);
    await signInAs(d.admin.id);
    expect(results.every((r) => r?.ok)).toBe(true);
    expect(await pendingFor(id)).toHaveLength(1);
  });

  it("puts a person on only one spot when an approval is sent twice at once", async () => {
    const id = await game("Two Spots", time.addDays(time.today(), 6), 2);
    await actions.saveCrew(null, form({ eventId: id, positionId: d.camera.id, personIds: [], openShifts: 2, intent: "publish" }));
    await signInAs(d.cal.id);
    await actions.pickUpShift(null, form({ token: d.cal.scheduleToken, eventId: id, positionId: d.camera.id }));
    await signInAs(d.admin.id);
    const [req] = await pendingFor(id);
    const results = await Promise.all([1, 2, 3].map(() => actions.approvePickup(null, form({ id: req.id }))));
    expect(results.filter((r) => r?.ok)).toHaveLength(1);
    expect(results.filter((r) => r?.error === "That request was already handled.")).toHaveLength(2);
    expect((await cameras(id)).filter((s) => s.personId === d.cal.id)).toHaveLength(1);
  });

  it("fills the one open spot once when every crew member asks and it's approved for all of them at once", async () => {
    const id = await game("Last Spot", time.addDays(time.today(), 7), 1);
    await actions.saveCrew(null, form({ eventId: id, positionId: d.camera.id, personIds: [], openShifts: 1, intent: "publish" }));
    // Each signed in on their own phone; the test's one cookie jar asks one after another, then approves all at once.
    for (const p of [d.ann, d.ben, d.cal]) {
      await signInAs(p.id);
      await actions.pickUpShift(null, form({ token: p.scheduleToken, eventId: id, positionId: d.camera.id }));
    }
    await signInAs(d.admin.id);
    const asks = await pendingFor(id);
    expect(asks).toHaveLength(3);
    const results = await Promise.all(asks.map((r) => actions.approvePickup(null, form({ id: r.id }))));
    expect(results.filter((r) => r?.ok)).toHaveLength(1);
    const filled = (await cameras(id)).filter((s) => s.personId);
    expect(filled).toHaveLength(1);
    // The others aren't left marked approved for a shift they didn't get.
    const decided = await d.db.select().from(d.s.pickupRequests).where(eq(d.s.pickupRequests.eventId, id));
    expect(decided.filter((r) => r.status === "approved").map((r) => r.personId)).toEqual([filled[0].personId]);
  });

  it("asks for, accepts and approves a swap once when each button is tapped twice", async () => {
    const one = await game("Swap Tap One", time.addDays(time.today(), 12), 1);
    const two = await game("Swap Tap Two", time.addDays(time.today(), 13), 1);
    await actions.saveCrew(null, form({ eventId: one, positionId: d.camera.id, personIds: [d.ann.id], intent: "publish" }));
    await actions.saveCrew(null, form({ eventId: two, positionId: d.camera.id, personIds: [d.ben.id], intent: "publish" }));
    const annShift = (await cameras(one))[0].id;
    const benShift = (await cameras(two))[0].id;

    await signInAs(d.ann.id);
    const ask = () => swaps.requestSwap(null, form({ shiftId: annShift, withShiftId: benShift }));
    await Promise.all([ask(), ask()]);
    const asked = await d.db.select().from(d.s.shiftSwaps).where(eq(d.s.shiftSwaps.fromShiftId, annShift));
    expect(asked).toHaveLength(1);

    await signInAs(d.ben.id);
    const answers = await Promise.all([1, 2].map(() => swaps.answerSwap(null, form({ id: asked[0].id, answer: "accept" }))));
    expect(answers.filter((r) => r?.ok)).toHaveLength(1);

    await signInAs(d.admin.id);
    const approvals = await Promise.all([1, 2].map(() => swaps.approveSwap(null, form({ id: asked[0].id }))));
    expect(approvals.filter((r) => r?.ok)).toHaveLength(1);
    expect((await cameras(one))[0].personId).toBe(d.ben.id);
    expect((await cameras(two))[0].personId).toBe(d.ann.id);
    const [after] = await d.db.select().from(d.s.shiftSwaps).where(eq(d.s.shiftSwaps.id, asked[0].id));
    expect(after.status).toBe("approved");
  });

  it("keeps one open clock-in for each of many people clocking in at once", async () => {
    const people = await d.db
      .insert(d.s.people)
      .values(
        Array.from({ length: 15 }, (_, i) => ({
          firstName: `Rush${i}`,
          lastName: "Tester",
          email: `rush${i}@example.edu`,
          type: "student" as const,
          role: "scheduler" as const,
        })),
      )
      .returning();
    await d.db.insert(d.s.personPositions).values(people.map((p) => ({ personId: p.id, positionId: d.office.id, hourlyRateCents: 1100 })));
    // Office Hours, which schedulers clock into without a shift. Each person, signed in, taps twice at the same moment
    // (the test's one cookie jar means one person after another).
    for (const p of people) {
      await signInAs(p.id);
      await Promise.all([1, 2].map(() => actions.clockIn(null, form({ token: p.scheduleToken!, positionId: d.office.id, anytime: "1" }))));
    }
    await signInAs(d.admin.id);
    const open = await d.db.select().from(d.s.timePunches);
    for (const p of people) expect(open.filter((x) => x.personId === p.id && !x.clockOut)).toHaveLength(1);
  });
});

describe("rate limits", () => {
  it("lets exactly the limit through when hits arrive all at once", async () => {
    const { allowHit } = await import("@/lib/rate-limit");
    const results = await Promise.all(Array.from({ length: 20 }, () => allowHit("test:burst", 5, 60)));
    expect(results.filter(Boolean)).toHaveLength(5);
    expect(await allowHit("test:other", 5, 60)).toBe(true);
  });

  it("starts counting again once the window has passed", async () => {
    const { allowHit } = await import("@/lib/rate-limit");
    for (let i = 0; i < 3; i++) await allowHit("test:window", 3, 60);
    expect(await allowHit("test:window", 3, 60)).toBe(false);
    await d.db.update(d.s.rateLimits).set({ windowStart: "2000-01-01 00:00:00+00" }).where(eq(d.s.rateLimits.key, "test:window"));
    expect(await allowHit("test:window", 3, 60)).toBe(true);
  });
});

describe("error log", () => {
  it("saves errors for Admin settings › Errors, newest first", async () => {
    const { logError, listErrors, errorCount } = await import("@/lib/errors");
    await logError({ source: "server", message: "Database timed out", path: "GET /schedule", digest: "123" });
    await logError({ source: "browser", message: "TypeError: x is undefined", path: "/time-clock", personId: d.ann.id });
    const [latest, earlier] = await listErrors();
    expect(latest).toMatchObject({ source: "browser", path: "/time-clock", personName: "Ann Tester" });
    expect(earlier).toMatchObject({ source: "server", message: "Database timed out", digest: "123" });
    expect(await errorCount(7)).toBe(2);
  });
});
