import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Five things admins can now set (Jake, 2026-10-21): the department name, the weather's
// city, employee types, show type rates, and roles the department adds.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let admin: typeof import("@/app/admin/actions");
let types: typeof import("@/app/staff/employee-types/actions");
let rates: typeof import("@/app/payroll/show-type-rates/actions");

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  admin = await import("@/app/admin/actions");
  types = await import("@/app/staff/employee-types/actions");
  rates = await import("@/app/payroll/show-type-rates/actions");
});

/** Reloads the names and rate types the way a new page would. */
async function fresh() {
  const { forgetTimePrefs, getDb } = await import("@/db");
  forgetTimePrefs();
  await getDb();
}

describe("department name and weather city", () => {
  it("saves and shows up in the branding", async () => {
    await signInAs(d.admin.id);
    expect(await admin.saveDepartmentName(null, form({ name: "  Tiger   Vision " }))).toHaveProperty("ok");
    const { getBranding, weatherPlace, DEFAULT_WEATHER_PLACE } = await import("@/lib/settings");
    expect((await getBranding()).departmentName).toBe("Tiger Vision");
    expect(await weatherPlace()).toBe(DEFAULT_WEATHER_PLACE);
    expect(await admin.saveWeatherPlace(null, form({ name: "Starkville, Mississippi", lat: "33.450412", lng: "-88.818397" }))).toHaveProperty("ok");
    expect(await weatherPlace()).toEqual({ name: "Starkville, Mississippi", lat: 33.4504, lng: -88.8184 });
    expect(await admin.saveWeatherPlace(null, form({ name: "Nowhere" }))).toHaveProperty("error");
    expect(await admin.saveWeatherPlace(null, form({ reset: "1" }))).toHaveProperty("ok");
    expect((await weatherPlace()).name).toBe(DEFAULT_WEATHER_PLACE.name);
  });
});

describe("employee types", () => {
  it("adds, renames and protects a type in use", async () => {
    await signInAs(d.admin.id);
    expect(await types.addEmployeeType(null, form({ name: "Graduate Assistant", worksLike: "tes" }))).toHaveProperty("ok");
    expect(await types.addEmployeeType(null, form({ name: "graduate assistant", worksLike: "tes" }))).toHaveProperty("error");
    const [ga] = await d.db
      .select()
      .from(d.s.employeeTypes)
      .where((await import("drizzle-orm")).eq(d.s.employeeTypes.name, "Graduate Assistant"));
    await fresh();
    await redirectOf(
      actions.createPerson(
        form({ firstName: "Gia", lastName: "Tester", email: "gia@example.edu", employeeTypeId: ga.id, type: "student", positionIds: [d.camera.id] }),
      ),
    );
    const { eq } = await import("drizzle-orm");
    const [gia] = await d.db.select().from(d.s.people).where(eq(d.s.people.email, "gia@example.edu"));
    // The picked type decides what they work like, whatever the form's kind said.
    expect(gia.type).toBe("tes");
    expect(gia.employeeTypeId).toBe(ga.id);
    const { typeLabel } = await import("@/lib/employee-types");
    expect(typeLabel(gia.type, gia.employeeTypeId)).toBe("Graduate Assistant");
    expect(await types.deleteEmployeeType(null, form({ id: ga.id }))).toHaveProperty("error");
    expect(await types.saveEmployeeType(null, form({ id: ga.id, name: "Grad Assistant", worksLike: "student" }))).toHaveProperty("ok");
    const [after] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, gia.id));
    expect(after.type).toBe("student");
    await fresh();
    expect(typeLabel("student", gia.employeeTypeId)).toBe("Grad Assistant");
    // Everyone from before the change has their built-in type's name.
    expect(typeLabel("student", null)).toBe("Student");
  });
});

describe("show type rates", () => {
  it("adds a rate type, pays it on the show type picked, and can't delete it while used", async () => {
    await signInAs(d.admin.id);
    expect(await rates.addRateType(null, form({ name: "Bowl Game", perHour: "0" }))).toHaveProperty("ok");
    expect(await rates.addRateType(null, form({ name: "digital", perHour: "1" }))).toHaveProperty("error");
    await fresh();
    const pay = await import("@/lib/pay");
    expect(pay.rateKinds()).toContain("c1");
    expect(await actions.setPositionRate(null, form({ positionId: d.camera.id, rate: "12.50", rate_c1: "150" }))).toHaveProperty("ok");
    expect(await rates.saveShowTypeRates(null, form({ [`rate-${d.show.id}`]: "c1" }))).toHaveProperty("ok");
    await fresh();
    expect(pay.payBasis("Digital broadcast")).toBe("c1");
    const { eq } = await import("drizzle-orm");
    const [camera] = await d.db.select().from(d.s.positions).where(eq(d.s.positions.id, d.camera.id));
    const rate = pay.personRate("student", "Digital broadcast", null, camera);
    expect(rate).toEqual({ basis: "c1", cents: 15000 });
    expect(pay.payFor(rate!, 4)).toBe(15000);
    expect(pay.rateLabel(rate!)).toBe("$150.00 Bowl Game");
    expect(await rates.deleteRateType(null, form({ key: "c1" }))).toHaveProperty("error");
    // Renaming a built-in rate type and paying it per game.
    expect(await rates.saveRateType(null, form({ key: "vb", name: "Videoboard", perHour: "0" }))).toHaveProperty("ok");
    expect(await rates.saveShowTypeRates(null, form({ [`rate-${d.show.id}`]: "auto" }))).toHaveProperty("ok");
    expect(await rates.deleteRateType(null, form({ key: "c1" }))).toHaveProperty("ok");
    await fresh();
    expect(pay.rateKindLabel("vb")).toBe("Videoboard");
    expect(pay.payBasis("Digital broadcast")).toBe("hourly");
    expect(pay.rateKinds()).not.toContain("c1");
  });
});

describe("roles", () => {
  it("adds a role with administrator jobs and gives them only those", async () => {
    await signInAs(d.admin.id);
    expect(await admin.addRole(null, form({ name: "Administrator", base: "scheduler" }))).toHaveProperty("error");
    expect(await admin.addRole(null, form({ name: "Crew Chief", base: "scheduler", powers: ["timeClock", "leave", "bogus"] }))).toHaveProperty("ok");
    const [chief] = await d.db.select().from(d.s.customRoles);
    expect(chief.powers.sort()).toEqual(["leave", "timeClock"]);
    expect(
      await admin.savePermissions(null, form({ personId: d.sched.id, role: `custom:${chief.id}`, active: "on", showTypeIds: [d.show.id] })),
    ).toHaveProperty("ok");
    const { eq } = await import("drizzle-orm");
    const [sam] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.sched.id));
    expect(sam.role).toBe("scheduler");
    expect(sam.customRoleId).toBe(chief.id);

    await signInAs(d.sched.id);
    const perms = await import("@/lib/permissions");
    const me = await perms.viewer();
    expect(me?.roleName).toBe("Crew Chief");
    expect(perms.can(me, "timeClock")).toBe(true);
    expect(perms.can(me, "payroll")).toBe(false);
    await expect(perms.requirePower("leave")).resolves.toBeTruthy();
    await expect(actions.setPositionRate(null, form({ positionId: d.camera.id, rate: "1" }))).rejects.toThrow(/permission/);

    // Built on Employee, a role has no administrator jobs.
    await signInAs(d.admin.id);
    expect(await admin.saveRole(null, form({ id: chief.id, name: "Crew Chief", base: "employee", powers: ["timeClock"] }))).toHaveProperty("ok");
    const [moved] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.sched.id));
    expect(moved.role).toBe("employee");
    await signInAs(d.sched.id);
    expect(perms.can(await perms.viewer(), "timeClock")).toBe(false);

    await signInAs(d.admin.id);
    expect(await admin.deleteRole(null, form({ id: chief.id }))).toHaveProperty("ok");
    const [gone] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.sched.id));
    expect(gone.customRoleId).toBeNull();
  });
});
