import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// The department's own numbers and switches (Jake, 2026-10-21): Kronos unit, pay period length, late
// minutes, clock-in window, reminder times, week start, Week Ahead time, email sender, feedback copy,
// default crew size, show type colors, and the Leave and Availability tabs.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let admin: typeof import("@/app/admin/actions");
let actions: typeof import("@/app/actions");

beforeAll(async () => {
  d = await seedDepartment();
  admin = await import("@/app/admin/actions");
  actions = await import("@/app/actions");
});

async function fresh() {
  const { forgetTimePrefs, getDb } = await import("@/db");
  forgetTimePrefs();
  await getDb();
}

describe("payroll and time rules", () => {
  it("saves each and reads them back", async () => {
    await signInAs(d.admin.id);
    const { rules, toUnits } = await import("@/lib/rules");
    expect(await admin.saveUnitDollars(null, form({ dollars: "$20" }))).toHaveProperty("ok");
    expect(await admin.saveUnitDollars(null, form({ dollars: "0" }))).toHaveProperty("error");
    expect(await admin.savePayPeriodStart(null, form({ length: "monthly" }))).toHaveProperty("ok");
    expect(await admin.saveLateRules(null, form({ lateAfter: "7", from: "3", to: "off" }))).toHaveProperty("ok");
    expect(await admin.saveLateRules(null, form({ lateAfter: "7", from: "10", to: "5" }))).toHaveProperty("error");
    expect(await admin.saveClockInEarly(null, form({ minutes: "any" }))).toHaveProperty("ok");
    expect(await admin.saveReminderTimes(null, form({ first: "2880", second: "off" }))).toHaveProperty("ok");
    expect(await admin.saveReminderTimes(null, form({ first: "120", second: "120" }))).toHaveProperty("error");
    expect(await admin.saveWeekAheadTime(null, form({ day: "5", hour: "15" }))).toHaveProperty("ok");
    await fresh();
    expect(rules()).toMatchObject({
      unitDollars: 20,
      periodLength: "monthly",
      lateAfter: 7,
      lateReportFrom: 3,
      lateReportTo: null,
      clockInEarly: null,
      reminderFirst: 2880,
      reminderSecond: null,
      weekAheadDay: 5,
      weekAheadHour: 15,
    });
    expect(toUnits(5000)).toBe(2.5);
    const { pickPeriod } = await import("@/lib/pay-period");
    expect(pickPeriod("2026-10-21", "2026-01-04").from).toBe("2026-10-01");
  });

  it("starts weeks on the picked day", async () => {
    await signInAs(d.admin.id);
    expect(
      await admin.saveTimeLanguage(
        null,
        form({ country: "US", timeZone: "America/Chicago", dateFormat: "mdy", timeFormat: "12", weekStartsOn: "1" }),
      ),
    ).toHaveProperty("ok");
    await fresh();
    const { weekStart, weekdayHeaders } = await import("@/lib/time");
    expect(weekStart("2026-10-21")).toBe("2026-10-19");
    expect(weekStart("2026-10-18")).toBe("2026-10-12");
    expect(weekdayHeaders()[0]).toBe("Mon");
  });
});

describe("email sender and feedback copy", () => {
  it("saves a name, reply-to and copy address", async () => {
    await signInAs(d.admin.id);
    expect(await admin.saveEmailSender(null, form({ fromName: "Tiger <Vision>", replyTo: "boss@example.edu" }))).toHaveProperty("ok");
    expect(await admin.saveEmailSender(null, form({ fromName: "", replyTo: "nope" }))).toHaveProperty("error");
    expect(await admin.saveFeedbackCopy(null, form({ to: "boss@example.edu" }))).toHaveProperty("ok");
    const { emailSender } = await import("@/lib/settings");
    expect(await emailSender()).toEqual({ fromName: "Tiger Vision", replyTo: "boss@example.edu", feedbackCopy: "boss@example.edu" });
  });
});

describe("crew size, colors and tabs", () => {
  it("uses a position's default crew size and a custom color", async () => {
    await signInAs(d.admin.id);
    const { eq } = await import("drizzle-orm");
    await d.db.update(d.s.positions).set({ defaultCount: 3 }).where(eq(d.s.positions.id, d.camera.id));
    const [camera] = await d.db.select().from(d.s.positions).where(eq(d.s.positions.id, d.camera.id));
    expect(await actions.addShowType(null, form({ name: "Hockey", color: "#12ABef", positionIds: [d.camera.id] }))).toHaveProperty("ok");
    const [hockey] = await d.db.select().from(d.s.showTypes).where(eq(d.s.showTypes.name, "Hockey"));
    expect(hockey.color).toBe("#12abef");
    await actions.addShowTypePosition(form({ showTypeId: hockey.id, name: "Director" }));
    await actions.addShowTypePosition(form({ showTypeId: hockey.id, name: camera.name }));
    const uses = await d.db.select().from(d.s.showTypePositions).where(eq(d.s.showTypePositions.showTypeId, hockey.id));
    // Camera was picked on the form (its count there wins); Director wasn't, so it starts at its default of 1.
    expect(uses.find((u) => u.positionId === d.director.id)?.count).toBe(1);
    const [hockey2] = await d.db.insert(d.s.showTypes).values({ name: "Hockey 2", color: "teal" }).returning();
    await actions.addShowTypePosition(form({ showTypeId: hockey2.id, name: camera.name }));
    const [cam2] = await d.db.select().from(d.s.showTypePositions).where(eq(d.s.showTypePositions.showTypeId, hockey2.id));
    expect(cam2.count).toBe(3);
    await actions.setShowTypeColor(form({ id: hockey.id, color: "<script>" }));
    const [after] = await d.db.select().from(d.s.showTypes).where(eq(d.s.showTypes.id, hockey.id));
    expect(after.color).toBe("slate");
    const { showColor, showColorCss } = await import("@/lib/show-colors");
    expect(showColor("#12abef").dot).toBe("show-dot-12abef");
    expect(showColorCss(["#12abef", "red;}"])).toContain(".show-dot-12abef{background-color:#12abef}");
    expect(showColorCss(["red;}"])).toBe("");
  });

  it("turns the Leave and Availability tabs off", async () => {
    await signInAs(d.admin.id);
    await admin.saveFeature(form({ feature: "leave", on: "0" }));
    await admin.saveFeature(form({ feature: "availability", on: "0" }));
    await fresh();
    const { features } = await import("@/lib/features");
    expect(features()).toMatchObject({ leave: false, availability: false, availabilityDue: false });
    await signInAs(d.ann.id);
    expect(await actions.requestLeave(null, form({ startDay: "2026-12-01", endDay: "2026-12-02" }))).toHaveProperty("error");
  });
});
