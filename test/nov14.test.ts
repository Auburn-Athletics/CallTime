import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Jake, 2026-11-13 (walkthrough as student, scheduler and admin): the fixes it asked for.

let d: Awaited<ReturnType<typeof seedDepartment>>;

beforeAll(async () => {
  d = await seedDepartment();
});

describe("own profile", () => {
  it("doesn't let a student change their employee type or Banner ID", async () => {
    const { eq } = await import("drizzle-orm");
    await d.db.update(d.s.people).set({ bannerId: "904000001", graduationDate: "2027-05-01" }).where(eq(d.s.people.id, d.ann.id));
    const { updateMyProfile } = await import("@/app/actions/signin");
    await signInAs(d.ann.id);
    const to = await redirectOf(
      updateMyProfile(
        form({ firstName: "Annie", lastName: "Tester", email: "ann@example.edu", type: "full_time", bannerId: "904999999", graduationMonth: "2027-05" }),
      ),
    );
    expect(to).toBe("/profile?saved=1");
    const [me] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.ann.id));
    expect(me.firstName).toBe("Annie");
    expect(me.type).toBe("student");
    expect(me.bannerId).toBe("904000001");
  });

  it("still lets an administrator change their own", async () => {
    const { eq } = await import("drizzle-orm");
    const { updateMyProfile } = await import("@/app/actions/signin");
    await signInAs(d.admin.id);
    await redirectOf(updateMyProfile(form({ firstName: "Ada", lastName: "Tester", email: "ada@example.edu", type: "full_time" })));
    const [me] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.admin.id));
    expect(me.type).toBe("full_time");
  });
});
