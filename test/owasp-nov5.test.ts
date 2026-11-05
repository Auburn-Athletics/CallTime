import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Fixes from the Nov 5 OWASP review: safe redirects, documents need an active person, own profile can't change type or Banner ID.

let d: Awaited<ReturnType<typeof seedDepartment>>;

beforeAll(async () => {
  d = await seedDepartment();
});

describe("safeNext", () => {
  it("keeps paths on this site and refuses anything that can leave it", async () => {
    const { safeNext } = await import("@/lib/auth");
    expect(safeNext("/schedule?week=2")).toBe("/schedule?week=2");
    for (const bad of ["//evil.example", "/\\evil.example", "/\\/evil.example", "https://evil.example", "/a\tb", "/a\nb", "evil", "", null]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});

describe("shared documents", () => {
  it("need a signed-in, active person", async () => {
    const { GET } = await import("@/app/files/[id]/route");
    const ask = () => GET(new Request("http://x/files/1"), { params: Promise.resolve({ id: "1" }) });
    await signInAs(null);
    expect((await ask()).status).toBe(401);
    await signInAs(d.ann.id);
    expect((await ask()).status).toBe(404);
    await d.db.update(d.s.people).set({ active: false }).where(eq(d.s.people.id, d.ann.id));
    expect((await ask()).status).toBe(401);
    await d.db.update(d.s.people).set({ active: true }).where(eq(d.s.people.id, d.ann.id));
  });
});

describe("My Profile", () => {
  it("saves contact details but not employee type or Banner ID", async () => {
    const { updateMyProfile } = await import("@/app/actions");
    await d.db.update(d.s.people).set({ bannerId: "900123456", graduationDate: "2027-05-01" }).where(eq(d.s.people.id, d.ben.id));
    const [before] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.ben.id));
    await signInAs(d.ben.id);
    await redirectOf(
      updateMyProfile(
        form({
          firstName: "Benny",
          lastName: before.lastName,
          email: before.email ?? "",
          phone: "3345550123",
          type: "full_time",
          bannerId: "999999999",
          graduationMonth: "2027-05",
        }),
      ),
    );
    const [after] = await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.ben.id));
    expect(after.firstName).toBe("Benny");
    expect(after.phone).toBe("3345550123");
    expect(after.type).toBe(before.type);
    expect(after.bannerId).toBe(before.bannerId);
  });
});
