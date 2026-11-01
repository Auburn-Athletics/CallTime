import { beforeAll, describe, expect, it } from "vitest";
import { form, jar, seedDepartment, signInAs } from "./harness";

// Jake's Nov 1 ask: fix options 1 through 13 of the admin customization audit.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let gameId: number;

const reload = async () => {
  const { forgetTimePrefs, getDb } = await import("@/db");
  forgetTimePrefs();
  await getDb();
};

beforeAll(async () => {
  d = await seedDepartment();
  const [game] = await d.db
    .insert(d.s.events)
    .values({
      title: "Soccer vs. Ole Miss",
      showTypeId: d.show.id,
      callTime: "2030-11-02 17:00:00",
      startsAt: "2030-11-02 18:00:00",
      endsAt: "2030-11-02 21:00:00",
    })
    .returning();
  gameId = game.id;
});

describe("employee types with their own rules (1)", () => {
  it("an unpaid type pays nothing, and its own Kronos ID and hour limit are used", async () => {
    const [type] = await d.db
      .insert(d.s.employeeTypes)
      .values({ name: "Volunteer", worksLike: "student", paid: false, hourLimit: "none", kronosId: "employee" })
      .returning();
    await reload();
    const { paysNothing } = await import("@/lib/pay");
    const { kronosIdKind, typeHourLimit } = await import("@/lib/employee-types");
    expect(paysNothing({ type: "student", employeeTypeId: type.id })).toBe(true);
    expect(paysNothing({ type: "student", employeeTypeId: null })).toBe(false);
    expect(kronosIdKind("student", type.id)).toBe("employee");
    expect(kronosIdKind("student", null)).toBe("banner");
    expect(typeHourLimit(type.id)).toBeNull();
  });
});

describe("settings from Admin settings (2, 3, 5, 6, 7, 9, 10, 13)", () => {
  it("saves a choice and refuses one that isn't offered", async () => {
    await signInAs(d.admin.id);
    const { saveRuleChoices } = await import("@/app/admin/actions");
    expect(await saveRuleChoices(null, form({ certWarnDays: "60", birthdayHour: "10" }))).toEqual({ ok: "Saved." });
    expect(await saveRuleChoices(null, form({ certWarnDays: "61" }))).toHaveProperty("error");
    await reload();
    const { rules } = await import("@/lib/rules");
    expect(rules().certWarnDays).toBe(60);
    expect(rules().birthdayHour).toBe(10);
  });

  it("keeps graduation terms in order and offers Summer", async () => {
    const { saveRuleChoices } = await import("@/app/admin/actions");
    expect(await saveRuleChoices(null, form({ gradSpring: "9", gradSummer: "8", gradFall: "12" }))).toHaveProperty("error");
    expect(await saveRuleChoices(null, form({ gradSpring: "4", gradSummer: "7", gradFall: "12" }))).toEqual({ ok: "Saved." });
    await reload();
    const { graduationTerms } = await import("@/lib/people");
    const terms = graduationTerms("2026-11-01");
    expect(terms).toContainEqual({ value: "2027-07", label: "Summer 2027" });
    expect(terms.at(-1)).toEqual({ value: "2032-12", label: "Fall 2032" });
  });

  it("approves leave on the spot when leave approval is automatic", async () => {
    const { saveRuleChoices } = await import("@/app/admin/actions");
    await saveRuleChoices(null, form({ leaveApproval: "auto", leaveMaxDays: "14" }));
    await reload();
    const { requestLeave } = await import("@/app/actions");
    expect(await requestLeave(null, form({ personId: d.cal.id, startDay: "2030-12-01", endDay: "2030-12-20" }))).toHaveProperty("error");
    const r = await requestLeave(null, form({ personId: d.cal.id, startDay: "2030-12-01", endDay: "2030-12-02" }));
    expect(r.ok).toMatch(/approved/i);
    const { eq } = await import("drizzle-orm");
    const days = await d.db.select().from(d.s.unavailability).where(eq(d.s.unavailability.personId, d.cal.id));
    expect(days.map((x) => x.day).sort()).toEqual(["2030-12-01", "2030-12-02"]);
    await saveRuleChoices(null, form({ leaveApproval: "admin" }));
    await reload();
  });

  it("turning shift pickups off hides open shifts and stops pickups", async () => {
    const { saveFeature } = await import("@/app/admin/actions");
    await saveFeature(form({ feature: "pickups", on: "0" }));
    await reload();
    const { openShiftsFor } = await import("@/lib/data");
    expect(await openShiftsFor(d.ann.id, "2030-11-01 12:00:00")).toEqual([]);
    const { pickUpShift } = await import("@/app/actions");
    await signInAs(d.ann.id);
    expect(await pickUpShift(null, form({ eventId: gameId, positionId: d.camera.id }))).toEqual({ error: "Picking up shifts is turned off." });
    await signInAs(d.admin.id);
    await saveFeature(form({ feature: "pickups", on: "1" }));
    await reload();
  });

  it("uses the password and sign-in length rules", async () => {
    const { passwordProblem } = await import("@/lib/auth-rules");
    expect(passwordProblem("abcdefghij", "abcdefghij", null, 12)).toMatch(/12/);
    expect(passwordProblem("abcdefghijkl", "abcdefghijkl", null, 12)).toBeNull();
    const { makeSessionToken, readSessionToken } = await import("@/lib/session-token");
    const now = Date.now();
    const token = makeSessionToken(5, now, 1);
    expect(readSessionToken(token, now + 23 * 3_600_000)).toBe(5);
    expect(readSessionToken(token, now + 25 * 3_600_000)).toBeNull();
  });
});

describe("Shift Details for one game (8)", () => {
  it("a field typed on the game wins over the template, and clearing goes back", async () => {
    await d.db
      .insert(d.s.shiftDetailTemplates)
      .values({ showTypeId: d.show.id, sport: "", startAt: "Truck", pass: "no", passNote: "", dressCode: "Polo" });
    const { saveGameShiftDetails } = await import("@/app/admin/shift-details-actions");
    const { gameShiftDetails, listShiftDetailTemplates, shiftDetailsFor } = await import("@/lib/shift-details");
    expect(await saveGameShiftDetails(null, form({ eventId: gameId, pass: "yes", passNote: "Media gate" }))).toEqual({ ok: "Saved for this game." });
    const game = { showTypeId: d.show.id, title: "Soccer vs. Ole Miss" };
    const shown = shiftDetailsFor(await listShiftDetailTemplates(), game, (await gameShiftDetails([gameId])).get(gameId));
    expect(shown).toMatchObject({ startAt: "Truck", pass: "yes", passNote: "Media gate", dressCode: "Polo" });
    await saveGameShiftDetails(null, form({ eventId: gameId, clear: "1" }));
    expect((await gameShiftDetails([gameId])).size).toBe(0);
  });
});

describe("Dashboard for everyone (11) and tab names (12)", () => {
  it("hides a panel for everyone and keeps a starting layout", async () => {
    const { saveDashboardPanel } = await import("@/app/admin/actions");
    await saveDashboardPanel(form({ panel: "birthdays", on: "0" }));
    const { dashboardDepartment } = await import("@/lib/settings");
    expect((await dashboardDepartment()).off).toEqual(["birthdays"]);
    const { updateDashboard } = await import("@/app/actions");
    jar.delete("dashboard");
    await updateDashboard(form({ op: "toggle:files" }));
    await updateDashboard(form({ op: "everyone" }));
    expect((await dashboardDepartment()).start?.hidden).toEqual(["files"]);
    const { parsePrefs } = await import("@/lib/dashboard-prefs");
    expect(parsePrefs(undefined, (await dashboardDepartment()).start).hidden).toEqual(["files"]);
  });

  it("renames tabs, ignoring blanks", async () => {
    const { saveTabNamesForm } = await import("@/app/admin/actions");
    await saveTabNamesForm(null, form({ "/schedule": "Crew Calendar", "/staff": "  " }));
    const { tabNames } = await import("@/lib/settings");
    expect(await tabNames()).toEqual({ "/schedule": "Crew Calendar" });
  });
});

describe("Admin settings search and Setup Checklist", () => {
  it("finds settings by other words", async () => {
    const { searchSettings, SETTINGS_INDEX } = await import("@/lib/admin-index");
    expect(searchSettings("hour limit").map((e) => e.title)).toContain("Weekly Hour Limits");
    expect(searchSettings("vacation")[0].title).toBe("Leave");
    expect(searchSettings("")).toEqual([]);
    expect(new Set(SETTINGS_INDEX.map((e) => e.href)).size).toBe(SETTINGS_INDEX.length);
  });

  it("ticks off what's really saved", async () => {
    const { setupChecklist } = await import("@/lib/setup-checklist");
    const steps = Object.fromEntries((await setupChecklist()).map((s) => [s.id, s.done]));
    expect(steps["show-types"]).toBe(true);
    expect(steps.staff).toBe(true);
    expect(steps.game).toBe(true);
    expect(steps.name).toBe(false);
  });
});
