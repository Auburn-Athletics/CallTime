import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// Dec 8 2026 admin settings review: numbers and contacts that used to be fixed in the code.

let d: Awaited<ReturnType<typeof seedDepartment>>;

const reload = async () => {
  const { forgetTimePrefs, getDb } = await import("@/db");
  forgetTimePrefs();
  await getDb();
};

beforeAll(async () => {
  d = await seedDepartment();
  await signInAs(d.admin.id);
});

describe("new Admin settings rules", () => {
  it("start at the old fixed values", async () => {
    const { DEFAULT_RULES } = await import("@/lib/rules");
    expect(DEFAULT_RULES).toMatchObject({ tardyWarnAt: 3, overtimeAfter: 40, lateOpensBefore: 180, lateOpensAfter: 60, runLateMax: 60 });
    expect(DEFAULT_RULES).toMatchObject({ checklistKeepDays: 90, undoHours: 24, changesDay: 3, changesHour: 8, quietFrom: 23, quietTo: 7 });
    expect(DEFAULT_RULES).toMatchObject({ gameStart: 1020, gameOnAir: 1080, gameEnd: 1260 });
  });

  it("save, and refuse a value that isn't offered", async () => {
    const { saveRuleChoices } = await import("@/app/admin/actions");
    expect(await saveRuleChoices(null, form({ tardyWarnAt: "4", overtimeAfter: "37.5", runLateMax: "30", undoHours: "48" }))).toEqual({
      ok: "Saved.",
    });
    expect(await saveRuleChoices(null, form({ overtimeAfter: "41" }))).toHaveProperty("error");
    expect(await saveRuleChoices(null, form({ tardyWarnAt: "1" }))).toHaveProperty("error");
    await reload();
    const { rules } = await import("@/lib/rules");
    expect(rules()).toMatchObject({ tardyWarnAt: 4, overtimeAfter: 37.5, runLateMax: 30, undoHours: 48 });
  });

  it("keeps the term months and game times in order", async () => {
    const { saveRuleChoices } = await import("@/app/admin/actions");
    expect(await saveRuleChoices(null, form({ termSummer: "9", termFall: "8" }))).toHaveProperty("error");
    expect(await saveRuleChoices(null, form({ gameStart: "1200", gameOnAir: "1080", gameEnd: "1260" }))).toHaveProperty("error");
    expect(await saveRuleChoices(null, form({ termSummer: "7", termFall: "9" }))).toEqual({ ok: "Saved." });
  });
});

describe("what the new rules change", () => {
  it("tardy warnings follow the count and the term months", async () => {
    await reload();
    const { warnsAt, termOf } = await import("@/lib/tardies");
    expect(warnsAt(4)).toBe(true);
    expect(warnsAt(3)).toBe(false);
    expect(termOf("2027-06-15").label).toBe("Spring 2027");
    expect(termOf("2027-07-15").label).toBe("Summer 2027");
    expect(termOf("2027-09-15").label).toBe("Fall 2027");
  });

  it("Running Late offers choices up to the longest, and Quiet Hours start where the department says", async () => {
    const { runningLateChoices } = await import("@/lib/clock");
    expect(runningLateChoices()).toEqual([5, 10, 15, 30]);
    const { saveRuleChoices } = await import("@/app/admin/actions");
    await saveRuleChoices(null, form({ quietFrom: "22", quietTo: "6" }));
    await reload();
    const { quietDefault } = await import("@/lib/quiet-hours");
    expect(quietDefault()).toEqual({ from: "22:00", to: "06:00" });
  });
});

describe("Contact and Help", () => {
  it("falls back to CallTime's contact, saves one, and refuses bad links", async () => {
    const { supportContact } = await import("@/lib/contact");
    expect((await supportContact()).saved).toBe(false);
    const { saveSupportContact } = await import("@/app/admin/branding-actions");
    expect(
      await saveSupportContact(
        null,
        form({ name: "Athletics Media Support", email: "help@auburn.edu", phone: "", links: "Crew Handbook | https://example.edu/handbook" }),
      ),
    ).toHaveProperty("ok");
    const saved = await supportContact();
    expect(saved).toMatchObject({ name: "Athletics Media Support", email: "help@auburn.edu", saved: true });
    expect(saved.links).toEqual([{ label: "Crew Handbook", url: "https://example.edu/handbook" }]);
    expect(await saveSupportContact(null, form({ name: "x", email: "not an email", links: "" }))).toHaveProperty("error");
    expect(await saveSupportContact(null, form({ name: "x", email: "a@b.edu", links: "Bad | javascript:alert(1)" }))).toHaveProperty("error");
    expect(await saveSupportContact(null, form({ name: "x", email: "a@b.edu", links: "Plain | http://example.edu" }))).toHaveProperty("error");
    expect(await saveSupportContact(null, form({ name: "", email: "", phone: "", links: "" }))).toHaveProperty("ok");
    expect((await supportContact()).saved).toBe(false);
  });

  it("only an administrator can change it", async () => {
    await signInAs(d.ann.id);
    const { saveSupportContact } = await import("@/app/admin/branding-actions");
    await expect(saveSupportContact(null, form({ name: "x", email: "a@b.edu", links: "" }))).rejects.toThrow();
  });
});
