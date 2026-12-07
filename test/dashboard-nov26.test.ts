import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";
import { DEFAULT_RULES, parseRules, RULE_KEYS, tooLateToRelease } from "@/lib/rules";
import { opensInText } from "@/lib/opens-in";

// Dashboard changes from the fresh-eyes review (Jake, 2026-11-26): no releases close to call time
// (Admin settings › Scheduling), and the Clock In countdown text.

describe("release window rule", () => {
  it("starts at 6 hours and only takes the listed choices", () => {
    expect(DEFAULT_RULES.releaseCutoff).toBe(6);
    expect(parseRules({}).releaseCutoff).toBe(6);
    expect(parseRules({ [RULE_KEYS.releaseCutoff]: "0" }).releaseCutoff).toBe(0);
    expect(parseRules({ [RULE_KEYS.releaseCutoff]: "24" }).releaseCutoff).toBe(24);
    expect(parseRules({ [RULE_KEYS.releaseCutoff]: "5" }).releaseCutoff).toBe(6);
  });

  it("closes releases inside the window, and never when it's off", () => {
    const now = "2026-11-26 10:00:00";
    expect(tooLateToRelease("2026-11-26 15:59:00", now, 6)).toBe(true);
    expect(tooLateToRelease("2026-11-26 16:00:00", now, 6)).toBe(false);
    expect(tooLateToRelease("2026-11-27 09:00:00", now, 24)).toBe(true);
    expect(tooLateToRelease("2026-11-26 10:30:00", now, 0)).toBe(false);
  });
});

describe("Clock In countdown text", () => {
  it("reads in days, hours and minutes, then minutes and seconds", () => {
    expect(opensInText(3 * 86400 + 100)).toBe("3d 0h 01m");
    expect(opensInText(2 * 3600 + 38 * 60 + 5)).toBe("2:38:05");
    expect(opensInText(3600)).toBe("1:00:00");
    expect(opensInText(45 * 60 + 7)).toBe("0:45:07");
    expect(opensInText(0)).toBe("0:00:00");
  });
});

describe("releasing close to call time", () => {
  let d: Awaited<ReturnType<typeof seedDepartment>>;
  let actions: typeof import("@/app/actions");
  let shiftId: number;

  beforeAll(async () => {
    d = await seedDepartment();
    actions = await import("@/app/actions");
    const time = await import("@/lib/time");
    await signInAs(d.admin.id);
    const day = time.addDays(time.today(), 2);
    const to = await redirectOf(
      actions.createEvent(
        form({
          title: "Soccer vs. Auburn",
          showTypeId: d.show.id,
          day,
          start: "17:00",
          onAir: "18:00",
          end: "21:00",
          [`pos-${d.camera.id}`]: "on",
          [`count-${d.camera.id}`]: 2,
        }),
      ),
    );
    const eventId = Number(to.split("/").pop()!.split("?")[0]);
    await actions.saveCrew(null, form({ eventId, positionId: d.camera.id, personIds: [d.ann.id], intent: "publish" }));
    const [mine] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.personId, d.ann.id));
    shiftId = mine.id;
    // Call in 2 hours.
    const now = time.nowLocal();
    await d.db
      .update(d.s.shifts)
      .set({ startsAt: time.addMinutes(now, 120), endsAt: time.addMinutes(now, 360) })
      .where(eq(d.s.shifts.id, shiftId));
  });

  it("turns the release away inside the window, both the list and the release", async () => {
    await signInAs(d.ann.id);
    expect((await actions.releaseCandidates(shiftId))?.error).toMatch(/within 6 hours of call time/);
    const r = await actions.releaseShift(null, form({ shiftId, note: "Sick", sendTo: [d.cal.id] }));
    expect(r?.error).toMatch(/can't be released within 6 hours/);
    const [still] = await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.id, shiftId));
    expect(still.releasedAt).toBeNull();
  });

  it("follows the administrator's setting", async () => {
    const { saveRuleChoices } = await import("@/app/admin/actions");
    await signInAs(d.admin.id);
    expect(await saveRuleChoices(null, form({ releaseCutoff: "1" }))).toEqual({ ok: "Saved." });
    expect(await saveRuleChoices(null, form({ releaseCutoff: "5" }))).toHaveProperty("error");
    await signInAs(d.ann.id);
    const r = await actions.releaseShift(null, form({ shiftId, note: "Sick", sendTo: [d.cal.id] }));
    expect(r?.ok).toMatch(/released/);
    await signInAs(d.admin.id);
    await saveRuleChoices(null, form({ releaseCutoff: "6" }));
  });
});
