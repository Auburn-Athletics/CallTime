import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { form, jar, seedDepartment, signInAs } from "./harness";

// Departments, phase 2 (2026-11-01): a second department's administrator sees and changes only
// their own department, and someone in both departments shows up in both.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let hockey: { id: number };
let rinkCamera: { id: number };
let rinkGame: { id: number };
let footballGame: { id: number };
let otto: { id: number };
let benCert: { id: number };
let benAchievement: { id: number };

beforeAll(async () => {
  d = await seedDepartment();
  const { db, s } = d;
  await db.insert(s.departments).values({ id: 2, name: "Hockey Productions" }).onConflictDoNothing();
  [otto] = await db
    .insert(s.people)
    .values({ firstName: "Otto", lastName: "Tester", email: "otto@example.edu", type: "full_time", role: "admin" })
    .returning();
  // Otto belongs to department 2 only.
  await db.delete(s.departmentMembers).where(eq(s.departmentMembers.personId, otto.id));
  await db.insert(s.departmentMembers).values({ departmentId: 2, personId: otto.id, role: "admin" });
  // Ann works in both departments.
  await db.insert(s.departmentMembers).values({ departmentId: 2, personId: d.ann.id, role: "employee" });
  [hockey] = await db.insert(s.showTypes).values({ name: "Hockey", color: "sky", departmentId: 2 }).returning();
  // The same position name can live in both departments.
  [rinkCamera] = await db.insert(s.positions).values({ name: "Camera", hourlyRateCents: 1500, departmentId: 2 }).returning();
  [rinkGame] = await db
    .insert(s.events)
    .values({
      title: "Rink Night",
      showTypeId: hockey.id,
      callTime: "2030-01-10 17:00:00",
      startsAt: "2030-01-10 18:00:00",
      endsAt: "2030-01-10 21:00:00",
    })
    .returning();
  await db
    .insert(s.shifts)
    .values({ eventId: rinkGame.id, positionId: rinkCamera.id, startsAt: "2030-01-10 17:00:00", endsAt: "2030-01-10 21:00:00" });
  [footballGame] = await db
    .insert(s.events)
    .values({
      title: "Kickoff",
      showTypeId: d.show.id,
      callTime: "2030-01-11 17:00:00",
      startsAt: "2030-01-11 18:00:00",
      endsAt: "2030-01-11 21:00:00",
    })
    .returning();
  await db
    .insert(s.shifts)
    .values({ eventId: footballGame.id, positionId: d.camera.id, startsAt: "2030-01-11 17:00:00", endsAt: "2030-01-11 21:00:00" });
  // Department 1 only: a certification proof file and an achievement, both belonging to Ben.
  const [cert] = await db.insert(s.certifications).values({ name: "First Aid", createdAt: "2030-01-01 00:00:00" }).returning();
  [benCert] = await db
    .insert(s.personCertifications)
    .values({
      personId: d.ben.id,
      certificationId: cert.id,
      proofName: "card.pdf",
      proofType: "application/pdf",
      proof: Buffer.from("%PDF-1.4 fake"),
      updatedAt: "2030-01-01 00:00:00",
    })
    .returning();
  const [achievement] = await db.insert(s.achievements).values({ name: "Iron Crew", createdAt: "2030-01-01 00:00:00" }).returning();
  [benAchievement] = await db
    .insert(s.personAchievements)
    .values({ achievementId: achievement.id, personId: d.ben.id, awardedAt: "2030-01-01 00:00:00" })
    .returning();
});

describe("the department wall", () => {
  it("files new games and shifts under the show type's department", async () => {
    const { db, s } = d;
    const [game] = await db.select().from(s.events).where(eq(s.events.id, rinkGame.id));
    expect(game.departmentId).toBe(2);
    const shifts = await db.select().from(s.shifts).where(eq(s.shifts.eventId, rinkGame.id));
    expect(shifts.map((x) => x.departmentId)).toEqual([2]);
  });

  it("shows department 2's administrator only department 2", async () => {
    await signInAs(otto.id);
    const data = await import("@/lib/data");
    const { viewer } = await import("@/lib/permissions");
    expect((await viewer())?.role).toBe("admin");
    expect((await data.listShowTypes()).map((t) => t.name)).toEqual(["Hockey"]);
    expect((await data.listPositions()).map((p) => p.id)).toEqual([rinkCamera.id]);
    expect((await data.listEvents("2030-01-01", "2030-02-01")).map((e) => e.title)).toEqual(["Rink Night"]);
    expect(await data.getEvent(footballGame.id)).toBeNull();
    expect((await data.listPeople()).map((p) => p.firstName).sort()).toEqual(["Ann", "Otto"]);
    expect(await data.getPerson(d.ben.id, { here: true })).toBeNull();
    expect((await data.scheduledHours("2030-01-01", "2030-02-01")).every((r) => r.eventId === rinkGame.id)).toBe(true);
  });

  it("doesn't let department 2 change department 1", async () => {
    await signInAs(otto.id);
    const actions = await import("@/app/actions");
    await expect(actions.renameShowType(null, form({ id: d.show.id, name: "Mine now" }))).rejects.toThrow(/another department/);
    await expect(actions.deleteEvent(form({ id: footballGame.id }))).rejects.toThrow(/another department/);
    await expect(actions.setPersonActive(form({ id: d.ben.id, active: "" }))).rejects.toThrow(/isn't in this department/);
    const { db, s } = d;
    const [still] = await db.select().from(s.showTypes).where(eq(s.showTypes.id, d.show.id));
    expect(still.name).toBe("Digital broadcast");
    expect(await db.select().from(s.events).where(eq(s.events.id, footballGame.id))).toHaveLength(1);
  });

  it("puts what department 2 adds in department 2", async () => {
    await signInAs(otto.id);
    const actions = await import("@/app/actions");
    // Department 1 already has a Digital broadcast; department 2 can have its own.
    expect(await actions.addShowType(null, form({ name: "Digital broadcast", color: "rose" }))).toHaveProperty("ok");
    const { db, s } = d;
    const mine = await db
      .select()
      .from(s.showTypes)
      .where(and(eq(s.showTypes.name, "Digital broadcast"), eq(s.showTypes.departmentId, 2)));
    expect(mine).toHaveLength(1);
  });

  it("keeps department 1's administrator out of department 2", async () => {
    await signInAs(d.admin.id);
    const data = await import("@/lib/data");
    expect((await data.listShowTypes()).map((t) => t.name)).toEqual(["Digital broadcast"]);
    expect((await data.listEvents("2030-01-01", "2030-02-01")).map((e) => e.title)).toEqual(["Kickoff"]);
    expect((await data.listPeople()).some((p) => p.id === otto.id)).toBe(false);
  });

  it("ignores a picked department the person doesn't belong to", async () => {
    const { DEPT_COOKIE } = await import("@/lib/department");
    await signInAs(d.admin.id);
    jar.set(DEPT_COOKIE, "2");
    const data = await import("@/lib/data");
    expect((await data.listShowTypes()).map((t) => t.name)).toEqual(["Digital broadcast"]);
    jar.delete(DEPT_COOKIE);
  });

  it("lets either department's administrator see leave for someone in both", async () => {
    const { db, s } = d;
    await db
      .insert(s.leaveRequests)
      .values({ personId: d.ann.id, startDay: "2030-01-10", endDay: "2030-01-12", status: "pending", createdAt: "2029-12-01 09:00:00" });
    const data = await import("@/lib/data");
    await signInAs(otto.id);
    expect((await data.listLeave({ status: "pending" })).map((l) => l.personId)).toEqual([d.ann.id]);
    await signInAs(d.admin.id);
    expect((await data.listLeave({ status: "pending" })).map((l) => l.personId)).toEqual([d.ann.id]);
  });

  // Security review (2027-01-01): these three used to have no department check at all.
  it("keeps department 2 out of department 1's certification proof files", async () => {
    const { GET } = await import("@/app/staff/certifications/proof/[id]/route");
    await signInAs(d.admin.id);
    const mine = await GET(new Request("http://x"), { params: Promise.resolve({ id: String(benCert.id) }) });
    expect(mine.status).toBe(200);
    await signInAs(otto.id);
    const theirs = await GET(new Request("http://x"), { params: Promise.resolve({ id: String(benCert.id) }) });
    expect(theirs.status).toBe(404);
  });

  it("doesn't let department 2 give or take back department 1's achievements", async () => {
    const achievements = await import("@/app/staff/achievements/actions");
    await signInAs(otto.id);
    // benAchievement's underlying achievement belongs to department 1; giving it from department 2 is refused.
    const [row] = await d.db.select().from(d.s.personAchievements).where(eq(d.s.personAchievements.id, benAchievement.id));
    await expect(achievements.giveAchievement(null, form({ achievementId: row.achievementId, personIds: [d.ben.id] }))).rejects.toThrow(
      /another department/,
    );
    await expect(achievements.removeEarned(form({ id: benAchievement.id }))).rejects.toThrow(/another department/);
    const { db, s } = d;
    expect(await db.select().from(s.personAchievements).where(eq(s.personAchievements.id, benAchievement.id))).toHaveLength(1);
    await signInAs(d.admin.id);
    await achievements.removeEarned(form({ id: benAchievement.id }));
    expect(await db.select().from(s.personAchievements).where(eq(s.personAchievements.id, benAchievement.id))).toHaveLength(0);
  });
});
