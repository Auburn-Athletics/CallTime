import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { form, seedDepartment, signInAs } from "./harness";

// Birthdays (Jake, 2026-10-27): the greeting on the day, Wish Happy Birthday, and birthday-wish achievements.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let time: typeof import("@/lib/time");

beforeAll(async () => {
  d = await seedDepartment();
  time = await import("@/lib/time");
  await d.db
    .update(d.s.people)
    // Month and day only, and shown to coworkers only when Ann turns it on (security review, 2026-11-18).
    .set({ birthday: `2000-${time.today().slice(5)}`, showBirthday: true })
    .where(eq(d.s.people.id, d.ann.id));
});

describe("birthday wishes", () => {
  it("lets a coworker wish someone happy birthday once, on the day, and counts it toward achievements", async () => {
    const actions = await import("@/app/birthday-actions");
    const lib = await import("@/lib/achievements");
    await signInAs(d.admin.id);
    const admin = await import("@/app/staff/achievements/actions");
    await admin.saveAchievement(null, form({ name: "First Wish", rule: "birthday_wishes", count: 1, active: "on" }));
    expect((await lib.listAchievements()).find((a) => a.name === "First Wish")!.ruleText).toBe("Wish 1 coworker a happy birthday");

    await signInAs(d.ben.id);
    expect((await actions.wishBirthday(d.ben.id)).error).toBeTruthy();
    expect((await actions.wishBirthday(d.ann.id)).ok).toMatch(/You wished .+ a happy birthday/);
    expect((await actions.wishBirthday(d.ann.id)).ok).toMatch(/already/);
    const notes = await d.db.select().from(d.s.notifications).where(eq(d.s.notifications.personId, d.ann.id));
    expect(notes.some((n) => /wished you a happy birthday/.test(n.message))).toBe(true);
    expect((await lib.achievementsOf(d.ben.id)).map((a) => a.name)).toContain("First Wish");

    const { wishesToday } = await import("@/lib/birthday-wishes");
    expect(await wishesToday(d.ann.id)).toMatchObject({ received: 1 });
    expect((await wishesToday(d.ben.id)).sentTo).toEqual([d.ann.id]);

    // Nobody else has a birthday today.
    await signInAs(d.ann.id);
    expect((await actions.wishBirthday(d.ben.id)).error).toBe("It isn't their birthday today.");
  });

  it("sends the birthday greeting once a day, from 8 AM", async () => {
    const { sendBirthdayGreetings } = await import("@/lib/birthday-wishes");
    const day = time.today();
    expect(await sendBirthdayGreetings(`${day} 07:30:00`)).toBe(0);
    expect(await sendBirthdayGreetings(`${day} 08:05:00`)).toBe(1);
    expect(await sendBirthdayGreetings(`${day} 09:05:00`)).toBe(0);
    const notes = await d.db.select().from(d.s.notifications).where(eq(d.s.notifications.personId, d.ann.id));
    expect(notes.some((n) => /^Happy birthday/.test(n.message))).toBe(true);
  });
});
