import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// Security review (2026-11-18): the last administrator can't be disabled.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let eq: typeof import("drizzle-orm").eq;

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  ({ eq } = await import("drizzle-orm"));
});

const activeOf = async (id: number) => (await d.db.select({ active: d.s.people.active }).from(d.s.people).where(eq(d.s.people.id, id)))[0].active;

describe("disabling administrators", () => {
  it("refuses to disable the last active administrator", async () => {
    // Ben is an administrator in this department only (department role), so Ada is the one account-wide administrator left.
    await d.db.update(d.s.departmentMembers).set({ role: "admin" }).where(eq(d.s.departmentMembers.personId, d.ben.id));
    await signInAs(d.ben.id);
    await actions.setPersonActive(form({ id: d.admin.id, active: "false" }));
    expect(await activeOf(d.admin.id)).toBe(true);
  });

  it("disables an administrator while another one remains", async () => {
    await d.db.update(d.s.people).set({ role: "admin" }).where(eq(d.s.people.id, d.ben.id));
    await signInAs(d.ben.id);
    await actions.setPersonActive(form({ id: d.admin.id, active: "false" }));
    expect(await activeOf(d.admin.id)).toBe(false);
    await actions.setPersonActive(form({ id: d.admin.id, active: "true" }));
    expect(await activeOf(d.admin.id)).toBe(true);
  });
});
