import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Certifications (Jake, 2026-10-21): positions can require one; people without a current one aren't offered them.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let certActions: typeof import("@/app/staff/certifications/actions");
let certs: typeof import("@/lib/certifications");
let data: typeof import("@/lib/data");
let time: typeof import("@/lib/time");
let rules: typeof import("@/lib/cert-rules");
let today: string;
let certId: number;

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  certActions = await import("@/app/staff/certifications/actions");
  certs = await import("@/lib/certifications");
  data = await import("@/lib/data");
  time = await import("@/lib/time");
  rules = await import("@/lib/cert-rules");
  today = time.today();
});

const game = async (title: string, day: string) =>
  Number(
    (
      await redirectOf(
        actions.createEvent(
          form({ title, showTypeId: d.show.id, day, start: "17:00", end: "20:00", [`pos-${d.camera.id}`]: "on", [`count-${d.camera.id}`]: 2 }),
        ),
      )
    )
      .split("/")
      .pop()!
      .split("?")[0],
  );

describe("dates", () => {
  it("works out when one expires and where it stands", () => {
    expect(rules.expiresFrom("2026-01-15", 12)).toBe("2027-01-14");
    expect(rules.expiresFrom("2026-01-31", 1)).toBe("2026-02-27");
    expect(rules.certStatus(null, "2026-10-21")).toBe("current");
    expect(rules.certStatus("2026-10-20", "2026-10-21")).toBe("expired");
    expect(rules.certStatus("2026-11-10", "2026-10-21")).toBe("soon");
    expect(rules.certStatus("2027-01-01", "2026-10-21")).toBe("current");
    expect(rules.statusText("soon", "2026-10-31", "2026-10-21")).toBe("Expires in 10 days");
  });
});

describe("setting them up", () => {
  it("is for administrators only", async () => {
    await signInAs(d.sched.id);
    await expect(certActions.saveCertification(null, form({ name: "Drone License", validMonths: 24 }))).rejects.toThrow();
  });

  it("adds one that Camera requires, and records Ann's", async () => {
    await signInAs(d.admin.id);
    expect(await certActions.saveCertification(null, form({ name: "Drone License", validMonths: 24, positionIds: [d.camera.id] }))).toEqual({
      ok: "Drone License added.",
    });
    expect(await certActions.saveCertification(null, form({ name: "drone license" }))).toHaveProperty("error");
    [{ id: certId }] = await certs.listCertifications();
    // Expires in 10 days: good for a game this week, not for one in three weeks.
    const r = await certActions.savePersonCert(null, form({ personId: d.ann.id, certificationId: certId, expiresOn: time.addDays(today, 10) }));
    expect(r).toEqual({ ok: "Drone License added." });
    expect(await certActions.savePersonCert(null, form({ personId: d.cal.id, certificationId: certId }))).toHaveProperty("error");
    await certActions.savePersonCert(null, form({ personId: d.cal.id, certificationId: certId, earnedOn: time.addDays(today, -30) }));
    const [cal] = await certs.certsOfPerson(d.cal.id);
    expect(cal.expiresOn).toBe(rules.expiresFrom(time.addDays(today, -30), 24));
  });
});

describe("scheduling", () => {
  it("only offers the position to people whose certification is current on game day", async () => {
    const soon = (await data.getEvent(await game("Soccer vs. Tech", time.addDays(today, 3))))!;
    const later = (await data.getEvent(await game("Soccer vs. State", time.addDays(today, 21))))!;
    const ids = async (e: typeof soon) => (await data.eligibleByPosition(e))[d.camera.id].map((p) => p.id).sort();
    expect(await ids(soon)).toEqual([d.ann.id, d.cal.id].sort());
    expect(await ids(later)).toEqual([d.cal.id]);
    const pickup = await data.pickupCandidates({ ...soon.shifts[0], showTypeId: soon.showTypeId });
    expect(pickup.map((p) => p.id)).not.toContain(d.ben.id);
  });

  it("flags anyone already on a shift past their expiration in Check Schedule", async () => {
    const id = await game("Soccer vs. Coast", time.addDays(today, 25));
    // The crew picker won't take Ann for it, so she's put on directly, the way a schedule made before her card expired would have her.
    await actions.saveCrew(null, form({ eventId: id, positionId: d.camera.id, personIds: [d.ann.id, d.cal.id], intent: "update" }));
    const saved = (await data.getEvent(id))!.shifts;
    expect(saved.map((s) => s.personId)).not.toContain(d.ann.id);
    expect(saved.map((s) => s.personId)).toContain(d.cal.id);
    const { eq } = await import("drizzle-orm");
    const open = saved.find((s) => !s.personId)!;
    await d.db.update(d.s.shifts).set({ personId: d.ann.id, status: "confirmed" }).where(eq(d.s.shifts.id, open.id));
    const { checkSchedule } = await import("@/lib/schedule-check");
    const { issues } = await checkSchedule(time.addDays(today, 24), time.addDays(today, 26));
    const flagged = issues.filter((i) => i.kind === "cert");
    expect(flagged).toHaveLength(1);
    expect(flagged[0].text).toContain("Ann");
    expect(flagged[0].text).toContain("Drone License");
  });

  it("lists who needs attention", async () => {
    const rows = await certs.certTracker(today);
    expect(rows.find((r) => r.personId === d.ann.id)?.status).toBe("soon");
    expect(rows.find((r) => r.personId === d.ben.id)?.status).toBe("missing");
    expect(rows.some((r) => r.personId === d.cal.id)).toBe(false);
    expect((await certs.missingCertsOf(d.ben.id)).map((m) => m.name)).toEqual(["Drone License"]);
  });
});

describe("reminders", () => {
  it("warns once before it expires and once after, not before 8 AM", async () => {
    expect(await certs.sendCertReminders(`${today} 06:00:00`)).toBe(0);
    expect(await certs.sendCertReminders(`${today} 09:00:00`)).toBe(1);
    expect(await certs.sendCertReminders(`${today} 09:05:00`)).toBe(0);
    const day = time.addDays(today, 11);
    expect(await certs.sendCertReminders(`${day} 09:00:00`)).toBe(1);
    expect(await certs.sendCertReminders(`${day} 09:05:00`)).toBe(0);
    const { eq } = await import("drizzle-orm");
    const notes = await d.db.select().from(d.s.notifications).where(eq(d.s.notifications.personId, d.ann.id));
    expect(notes.filter((n) => n.message.includes("Drone License"))).toHaveLength(2);
    const adminNotes = await d.db.select().from(d.s.notifications).where(eq(d.s.notifications.personId, d.admin.id));
    expect(adminNotes.some((n) => n.message.startsWith("Ann"))).toBe(true);
  });

  it("starts over when it's renewed", async () => {
    await signInAs(d.admin.id);
    await certActions.savePersonCert(null, form({ personId: d.ann.id, certificationId: certId, expiresOn: time.addDays(today, 20) }));
    expect(await certs.sendCertReminders(`${today} 10:00:00`)).toBe(1);
  });
});
