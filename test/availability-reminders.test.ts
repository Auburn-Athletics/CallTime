import { beforeAll, describe, expect, it } from "vitest";
import { eq, like } from "drizzle-orm";
import { seedDepartment } from "./harness";

// Availability Reminders (Jake, 2026-11-18): 3 days and 1 day before a month's availability is due,
// everyone who hasn't put in availability for that month is reminded, once each.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let time: typeof import("@/lib/time");
let month: string;
let due: string;

const nextMonth = (day: string) => {
  const m = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  m.setUTCMonth(m.getUTCMonth() + 1);
  return m.toISOString().slice(0, 7);
};

beforeAll(async () => {
  d = await seedDepartment();
  time = await import("@/lib/time");
  const { setSettings } = await import("@/lib/settings");
  const day = time.today();
  month = nextMonth(day);
  due = time.addDays(day, 3);
  await setSettings({ availabilityDueByMonth: JSON.stringify({ [month]: due }) });
  // Ann put in next month's availability. Ben only has an old class schedule nobody touched.
  await d.db.insert(d.s.availabilitySlots).values([
    { personId: d.ann.id, startDay: `${month}-05`, createdAt: time.nowLocal() },
    { personId: d.ben.id, startDay: "2026-01-05", repeatDays: "1,3", createdAt: "2026-01-02 10:00:00" },
  ]);
});

const remindedIds = async () =>
  (await d.db.select().from(d.s.notifications).where(like(d.s.notifications.message, "%availability is due%"))).map((n) => n.personId);

describe("availability reminders", () => {
  it("lists who hasn't put in the month's availability, leaving out administrators", async () => {
    const { missingAvailability } = await import("@/lib/availability-reminders");
    const ids = (await missingAvailability(month)).map((p) => p.id).sort();
    expect(ids).toEqual([d.sched.id, d.ben.id, d.cal.id].sort());
  });

  it("sends the 3-day reminder once, from 9 AM, and not on other days", async () => {
    const { sendAvailabilityReminders } = await import("@/lib/availability-reminders");
    const day = time.today();
    expect(await sendAvailabilityReminders(`${day} 08:30:00`)).toBe(0);
    expect(await sendAvailabilityReminders(`${day} 09:05:00`)).toBe(3);
    expect(await sendAvailabilityReminders(`${day} 09:10:00`)).toBe(0);
    expect(await sendAvailabilityReminders(`${time.addDays(day, 1)} 09:05:00`)).toBe(0);
    expect((await remindedIds()).sort()).toEqual([d.sched.id, d.ben.id, d.cal.id].sort());
  });

  it("sends the 1-day reminder only to whoever still hasn't", async () => {
    const { sendAvailabilityReminders } = await import("@/lib/availability-reminders");
    // Ben edits his class schedule, and Cal adds a new one for next month: repeating entries never count.
    await d.db.update(d.s.availabilitySlots).set({ updatedAt: time.nowLocal() }).where(eq(d.s.availabilitySlots.personId, d.ben.id));
    await d.db.insert(d.s.availabilitySlots).values({ personId: d.cal.id, startDay: `${month}-02`, repeatDays: "2,4", createdAt: time.nowLocal() });
    // Sam puts in a one-off day off next month; that counts.
    await d.db.insert(d.s.availabilitySlots).values({ personId: d.sched.id, startDay: `${month}-20`, createdAt: time.nowLocal() });
    expect(await sendAvailabilityReminders(`${time.addDays(due, -1)} 10:00:00`)).toBe(2);
    expect(await sendAvailabilityReminders(`${time.addDays(due, -1)} 11:00:00`)).toBe(0);
  });

  it("sends nothing when Availability Reminders is off", async () => {
    const { setFeatures, features } = await import("@/lib/features");
    const { sendAvailabilityReminders } = await import("@/lib/availability-reminders");
    const was = features();
    setFeatures({ ...was, availabilityReminders: false });
    const { setSettings } = await import("@/lib/settings");
    const later = time.addDays(due, 30);
    await setSettings({ availabilityDueByMonth: JSON.stringify({ [month]: due, [nextMonth(`${month}-01`)]: later }) });
    expect(await sendAvailabilityReminders(`${time.addDays(later, -3)} 10:00:00`)).toBe(0);
    setFeatures(was);
    expect(await sendAvailabilityReminders(`${time.addDays(later, -3)} 10:00:00`)).toBeGreaterThan(0);
  });
});
