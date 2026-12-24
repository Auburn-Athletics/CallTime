import { beforeAll, describe, expect, it } from "vitest";
import { form, signInAs } from "./harness";
import { adminTwoStepState, parseAdminTwoStep } from "@/lib/admin-two-step";

// Require 2-Step for Administrators (starting prompt, Dec 23 2026): off by default, a start date with a reminder first,
// then administrators without 2-Step Sign-In or Face ID work as employees until they turn one on.

describe("the rule", () => {
  const rule = { on: true, startsOn: "2027-02-01" };
  it("does nothing while off, or for an administrator who is protected", () => {
    expect(adminTwoStepState({ on: false, startsOn: null }, "2027-03-01", false)).toBe("ok");
    expect(adminTwoStepState(rule, "2027-03-01", true)).toBe("ok");
  });
  it("reminds before the start day and blocks from it", () => {
    expect(adminTwoStepState(rule, "2027-01-31", false)).toBe("due");
    expect(adminTwoStepState(rule, "2027-02-01", false)).toBe("blocked");
  });
  it("reads saved values safely", () => {
    expect(parseAdminTwoStep(null)).toEqual({ on: false, startsOn: null });
    expect(parseAdminTwoStep("nonsense")).toEqual({ on: false, startsOn: null });
    expect(parseAdminTwoStep(JSON.stringify({ on: true }))).toEqual({ on: false, startsOn: null }); // on needs a start day
    expect(parseAdminTwoStep(JSON.stringify(rule))).toEqual(rule);
  });
});

describe("in the app", () => {
  let d: Awaited<ReturnType<typeof seedDepartment>>;
  let permissions: typeof import("@/lib/permissions");
  let settings: typeof import("@/lib/settings");
  let admin: typeof import("@/app/admin/actions");
  let time: typeof import("@/lib/time");

  async function seedDepartment() {
    return (await import("./harness")).seedDepartment();
  }
  beforeAll(async () => {
    d = await seedDepartment();
    permissions = await import("@/lib/permissions");
    settings = await import("@/lib/settings");
    admin = await import("@/app/admin/actions");
    time = await import("@/lib/time");
  });

  it("is off to start: administrators keep their access", async () => {
    await signInAs(d.admin.id);
    const v = await permissions.viewer();
    expect(v?.role).toBe("admin");
    expect(v?.twoStep).toBeUndefined();
    expect((await settings.adminTwoStepRule()).on).toBe(false);
  });

  it("needs a start day after today", async () => {
    await signInAs(d.admin.id);
    const bad = await admin.saveAdminTwoStep(null, form({ on: "on", startsOn: time.today() }));
    expect(bad?.error).toMatch(/after today/i);
    const none = await admin.saveAdminTwoStep(null, form({ on: "on" }));
    expect(none?.error).toMatch(/pick the day/i);
    expect((await settings.adminTwoStepRule()).on).toBe(false);
    const ok = await admin.saveAdminTwoStep(null, form({ on: "on", startsOn: time.addDays(time.today(), 14) }));
    expect(ok?.ok).toBeTruthy();
    expect((await settings.adminTwoStepRule()).on).toBe(true);
  });

  it("only administrators can change it", async () => {
    await signInAs(d.ann.id);
    await expect(admin.saveAdminTwoStep(null, form({ startsOn: "2099-01-01" }))).rejects.toThrow();
  });

  it("shows a reminder before the start day and changes nothing else", async () => {
    await signInAs(d.admin.id);
    const v = await permissions.viewer();
    expect(v?.role).toBe("admin");
    expect(v?.twoStep?.state).toBe("due");
    await expect(permissions.requireRole("admin")).resolves.toBeTruthy();
  });

  it("pauses administrator access from the start day until they turn it on", async () => {
    await settings.setAdminTwoStepRule({ on: true, startsOn: time.today() });
    await signInAs(d.admin.id);
    const v = await permissions.viewer();
    expect(v?.role).toBe("employee");
    expect(v?.twoStep?.state).toBe("blocked");
    await expect(permissions.requireRole("admin")).rejects.toThrow();
    await expect(permissions.requireRole("scheduler")).rejects.toThrow();
    // Employees and schedulers are unaffected.
    await signInAs(d.sched.id);
    expect((await permissions.viewer())?.role).toBe("scheduler");

    // Turning on 2-Step Sign-In gives it back.
    await d.db
      .insert(d.s.twoStep)
      .values({ personId: d.admin.id, secret: "x", confirmedAt: `${time.today()} 08:00:00`, createdAt: `${time.today()} 08:00:00` });
    await signInAs(d.admin.id);
    const back = await permissions.viewer();
    expect(back?.role).toBe("admin");
    expect(back?.twoStep).toBeUndefined();
    await expect(permissions.requireRole("admin")).resolves.toBeTruthy();
  });

  it("can be turned off again", async () => {
    await signInAs(d.admin.id);
    const r = await admin.saveAdminTwoStep(null, form({ startsOn: "" }));
    expect(r?.ok).toBeTruthy();
    expect((await settings.adminTwoStepRule()).on).toBe(false);
  });
});
