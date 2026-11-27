import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { seedDepartment, signInAs } from "./harness";

// See What They See (Jake, 2026-11-26): administrators get a read-only look at someone's Dashboard. Only
// administrators, never of another administrator or themselves, and the page stays read-only and logged.

let d: Awaited<ReturnType<typeof seedDepartment>>;

beforeAll(async () => {
  d = await seedDepartment();
});

describe("previewViewer", () => {
  it("gives administrators the person's view", async () => {
    const { previewViewer } = await import("@/lib/permissions");
    await signInAs(d.admin.id);
    expect(await previewViewer(d.ann.id)).toMatchObject({ id: d.ann.id, role: "employee" });
    expect(await previewViewer(d.sched.id)).toMatchObject({ id: d.sched.id, role: "scheduler" });
  });

  it("gives nothing for administrators, themselves, unknown or turned-off people", async () => {
    const { previewViewer } = await import("@/lib/permissions");
    const { eq } = await import("drizzle-orm");
    await signInAs(d.admin.id);
    expect(await previewViewer(d.admin.id)).toBeNull();
    expect(await previewViewer(99999)).toBeNull();
    expect(await previewViewer(Number("x"))).toBeNull();
    await d.db.update(d.s.people).set({ active: false }).where(eq(d.s.people.id, d.cal.id));
    expect(await previewViewer(d.cal.id)).toBeNull();
    const [other] = await d.db
      .insert(d.s.people)
      .values({ firstName: "Otto", lastName: "Admin", email: "otto@example.edu", type: "full_time", role: "admin" })
      .returning();
    expect(await previewViewer(other.id)).toBeNull();
  });

  it("gives nothing to schedulers or employees", async () => {
    const { previewViewer } = await import("@/lib/permissions");
    await signInAs(d.sched.id);
    expect(await previewViewer(d.ann.id)).toBeNull();
    await signInAs(d.ben.id);
    expect(await previewViewer(d.ann.id)).toBeNull();
  });
});

describe("the preview page", () => {
  it("is logged, inert and doesn't mark shifts seen", () => {
    const page = readFileSync("src/app/page.tsx", "utf8");
    expect(page).toMatch(/previewViewer\(Number\(as\)\)[\s\S]*?await audit\("staff\.see_what_they_see"/);
    expect(page).toContain("if (unseen.length && !preview) await markShiftsSeen");
    expect(readFileSync("src/components/see-what-they-see.tsx", "utf8")).toMatch(/<div\s+inert/);
  });
});
