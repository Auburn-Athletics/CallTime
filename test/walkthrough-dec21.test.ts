import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

let d: Awaited<ReturnType<typeof seedDepartment>>;
let time: typeof import("@/lib/time");
beforeAll(async () => {
  d = await seedDepartment();
  time = await import("@/lib/time");
});

// Walkthrough build (Dec 21): Forgot to Clock Out requests.

const punch = async (personId: number, clockIn: string, clockOut: string | null) => {
  const [p] = await d.db.insert(d.s.timePunches).values({ personId, clockIn, clockOut }).returning();
  return p;
};
// Days are counted in department time, like the app does. Counting in UTC put "yesterday evening" in the future after about 6 PM Central.
const ago = (days: number, at: string) => `${time.addDays(time.today(), -days)} ${at}`;

describe("Forgot to Clock Out", () => {
  it("an employee asks, and nothing changes until an administrator approves", async () => {
    const { requestClockOutFix, approveCorrection } = await import("@/app/actions");
    const p = await punch(d.ann.id, ago(1, "16:00:00"), null);
    await signInAs(d.ann.id);
    const asked = await requestClockOutFix(
      null,
      form({ punchId: p.id, clockOut: `${ago(1, "20:30:00").replace(" ", "T").slice(0, 16)}`, note: "Phone died" }),
    );
    expect(asked?.ok).toBeTruthy();
    const [still] = await d.db.select().from(d.s.timePunches);
    expect(still.clockOut).toBeNull();
    const [c] = await d.db.select().from(d.s.timeCorrections);
    expect(c.status).toBe("open");
    // A second request for the same clock-in is refused.
    const again = await requestClockOutFix(null, form({ punchId: p.id, clockOut: ago(1, "21:00:00").replace(" ", "T").slice(0, 16) }));
    expect(again?.error).toMatch(/already asked/);
    // Employees can't approve.
    await expect(approveCorrection(form({ correctionId: c.id }))).rejects.toThrow();
    await signInAs(d.admin.id);
    const done = await approveCorrection(form({ correctionId: c.id }));
    expect(done?.ok).toBeTruthy();
    const [after] = await d.db.select().from(d.s.timePunches);
    expect(after.clockOut).toBe(ago(1, "20:30:00"));
    expect(after.approvedAt).toBeNull();
  });

  it("refuses someone else's clock-in, a time before clock-in, and a future time", async () => {
    const { requestClockOutFix } = await import("@/app/actions");
    const p = await punch(d.ben.id, ago(2, "16:00:00"), ago(2, "18:00:00"));
    await signInAs(d.ann.id);
    expect((await requestClockOutFix(null, form({ punchId: p.id, clockOut: ago(2, "19:00:00").replace(" ", "T").slice(0, 16) })))?.error).toMatch(
      /isn't yours/,
    );
    await signInAs(d.ben.id);
    expect((await requestClockOutFix(null, form({ punchId: p.id, clockOut: ago(2, "15:00:00").replace(" ", "T").slice(0, 16) })))?.error).toMatch(
      /after you clocked in/,
    );
    expect((await requestClockOutFix(null, form({ punchId: p.id, clockOut: ago(-3, "19:00:00").replace(" ", "T").slice(0, 16) })))?.error).toMatch(
      /hasn't happened/,
    );
  });

  it("an administrator can decline", async () => {
    const { requestClockOutFix, declineCorrection } = await import("@/app/actions");
    const p = await punch(d.cal.id, ago(3, "16:00:00"), ago(3, "18:00:00"));
    await signInAs(d.cal.id);
    await requestClockOutFix(null, form({ punchId: p.id, clockOut: ago(3, "19:00:00").replace(" ", "T").slice(0, 16) }));
    const rows = await d.db.select().from(d.s.timeCorrections);
    const mine = rows.find((r) => r.personId === d.cal.id)!;
    await signInAs(d.admin.id);
    expect((await declineCorrection(form({ correctionId: mine.id })))?.ok).toBe("Declined.");
    const [row] = (await d.db.select().from(d.s.timeCorrections)).filter((r) => r.id === mine.id);
    expect(row.status).toBe("declined");
    const [unchanged] = (await d.db.select().from(d.s.timePunches)).filter((x) => x.id === p.id);
    expect(unchanged.clockOut).toBe(ago(3, "18:00:00"));
  });
});
