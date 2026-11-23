import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// Disable Account on each profile, administrators only (Jake, 2026-11-20). The button is only drawn for
// administrators; these check the server refuses everyone else and that a disabled person can't sign in.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let auth: typeof import("@/lib/auth");
let session: typeof import("@/lib/session");
let eq: typeof import("drizzle-orm").eq;

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  auth = await import("@/lib/auth");
  session = await import("@/lib/session");
  ({ eq } = await import("drizzle-orm"));
});

const activeOf = async (id: number) => (await d.db.select({ active: d.s.people.active }).from(d.s.people).where(eq(d.s.people.id, id)))[0].active;

describe("Disable Account", () => {
  it("refuses schedulers and employees", async () => {
    for (const who of [d.sched.id, d.ben.id]) {
      await signInAs(who);
      await expect(actions.setPersonActive(form({ id: d.ann.id, active: "false" }))).rejects.toThrow();
      expect(await activeOf(d.ann.id)).toBe(true);
    }
  });

  it("signs the person out and keeps them from signing in until enabled again", async () => {
    await signInAs(d.ann.id);
    expect((await session.sessionPerson())?.id).toBe(d.ann.id);
    expect((await auth.activeStaffByEmail("ann@example.edu"))?.id).toBe(d.ann.id);

    await signInAs(d.admin.id);
    await actions.setPersonActive(form({ id: d.ann.id, active: "false" }));
    expect(await activeOf(d.ann.id)).toBe(false);

    // Their existing sign-in stops working, and no sign-in path finds them (code, password and Microsoft all use it).
    await signInAs(d.ann.id);
    expect(await session.sessionPerson()).toBeNull();
    expect(await auth.activeStaffByEmail("ann@example.edu")).toBeUndefined();

    await signInAs(d.admin.id);
    await actions.setPersonActive(form({ id: d.ann.id, active: "true" }));
    expect(await activeOf(d.ann.id)).toBe(true);
    expect((await auth.activeStaffByEmail("ann@example.edu"))?.id).toBe(d.ann.id);
  });

  it("won't let an administrator disable their own account", async () => {
    await signInAs(d.admin.id);
    await actions.setPersonActive(form({ id: d.admin.id, active: "false" }));
    expect(await activeOf(d.admin.id)).toBe(true);
  });
});
