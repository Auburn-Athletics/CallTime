import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Check Schedule and shift swaps (Jake, 2026-10-20).

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let data: typeof import("@/lib/data");
let time: typeof import("@/lib/time");

async function game(title: string, day: string, start: string, end: string, cameras: number) {
  const to = await redirectOf(
    actions.createEvent(form({ title, showTypeId: d.show.id, day, start, end, [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: cameras })),
  );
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

describe("check schedule", () => {
  it("lists unfilled spots and double-booked people", async () => {
    const day = time.addDays(time.today(), 20);
    const a = await game("Check A", day, "17:00", "20:00", 2);
    const b = await game("Check B", day, "18:00", "21:00", 1);
    await crew(a, [d.cal.id]);
    // The crew picker won't double-book anyone, so put Cal on the second game directly.
    const { eq } = await import("drizzle-orm");
    await d.db.update(d.s.shifts).set({ personId: d.cal.id, status: "confirmed" }).where(eq(d.s.shifts.eventId, b));
    const { checkSchedule } = await import("@/lib/schedule-check");
    const { issues } = await checkSchedule(day, time.addDays(day, 1));
    expect(issues.filter((i) => i.kind === "open").map((i) => i.text)).toEqual(["Check A: Camera, 1 spot open"]);
    expect(issues.some((i) => i.kind === "double" && i.text.startsWith("Cal Tester"))).toBe(true);
    expect(issues.some((i) => i.kind === "rate")).toBe(false);
  });
});

describe("shift swaps", () => {
  it("trades two shifts once the coworker accepts and an administrator approves", async () => {
    const one = await game("Swap One", time.addDays(time.today(), 10), "17:00", "20:00", 1);
    const two = await game("Swap Two", time.addDays(time.today(), 11), "17:00", "20:00", 1);
    await crew(one, [d.ann.id]);
    await crew(two, [d.ben.id]);
    const annShift = (await data.getEvent(one))!.shifts[0].id;
    const benShift = (await data.getEvent(two))!.shifts[0].id;
    const swaps = await import("@/app/swap-actions");

    await signInAs(d.ann.id);
    const { choices } = await swaps.swapChoices(annShift);
    expect(choices?.map((c) => c.shiftId)).toContain(benShift);
    expect((await swaps.requestSwap(null, form({ shiftId: annShift, withShiftId: benShift, note: "Exam" })))?.ok).toBeTruthy();

    // Ann can't answer her own request; Ben accepts it.
    const { openSwaps } = await import("@/lib/swaps");
    const [swap] = await openSwaps({ personId: d.ben.id });
    expect((await swaps.answerSwap(null, form({ id: swap.id, answer: "accept" })))?.error).toBeTruthy();
    await signInAs(d.ben.id);
    expect((await swaps.answerSwap(null, form({ id: swap.id, answer: "accept" })))?.ok).toBeTruthy();

    await signInAs(d.admin.id);
    expect((await data.adminRequests(time.nowLocal())).swaps.map((s) => s.id)).toEqual([swap.id]);
    expect((await swaps.approveSwap(null, form({ id: swap.id })))?.ok).toBeTruthy();
    expect((await data.getEvent(one))!.shifts[0].personId).toBe(d.ben.id);
    expect((await data.getEvent(two))!.shifts[0].personId).toBe(d.ann.id);
    expect((await data.getEvent(two))!.shifts[0].publishedAt).not.toBeNull();
    expect(await openSwaps()).toEqual([]);
  });

  it("doesn't offer a shift the coworker couldn't work", async () => {
    const day = time.addDays(time.today(), 12);
    const three = await game("Swap Three", day, "17:00", "20:00", 1);
    const four = await game("Swap Four", time.addDays(day, 1), "17:00", "20:00", 1);
    await crew(three, [d.cal.id]);
    await crew(four, [d.ann.id]);
    // Ann has the night of Cal's game off, so she can't take his shift.
    await d.db.insert(d.s.unavailability).values({ personId: d.ann.id, day });
    const annShift = (await data.getEvent(four))!.shifts[0].id;
    const calShift = (await data.getEvent(three))!.shifts[0].id;
    await signInAs(d.ann.id);
    const swaps = await import("@/app/swap-actions");
    expect((await swaps.swapChoices(annShift)).choices?.map((c) => c.shiftId)).not.toContain(calShift);
    expect((await swaps.requestSwap(null, form({ shiftId: annShift, withShiftId: calShift })))?.error).toBeTruthy();
    await signInAs(d.admin.id);
  });
});
