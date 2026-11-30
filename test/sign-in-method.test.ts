import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { form, seedDepartment, signInAs } from "./harness";

// Administrators and schedulers choose how they sign in (Jake, 2026-11-30).

vi.mock("@/lib/email", () => ({ emailConfigured: () => true, sendEmail: async () => true }));

let d: Awaited<ReturnType<typeof seedDepartment>>;
let auth: typeof import("@/app/auth-actions");
const PASSWORD = "rightPassword2026";

beforeAll(async () => {
  d = await seedDepartment();
  auth = await import("@/app/auth-actions");
  const { hashPassword } = await import("@/lib/auth");
  await d.db.insert(d.s.passwords).values({ personId: d.admin.id, hash: await hashPassword(PASSWORD), setAt: "2026-11-01 00:00:00" });
});

describe("How I Sign In", () => {
  it("starts as the emailed code", async () => {
    const { effectiveSignInMethod } = await import("@/lib/auth");
    expect(await effectiveSignInMethod(d.admin.id)).toBe("email");
  });

  it("won't pick Face ID or the app before they are set up", async () => {
    await signInAs(d.admin.id);
    expect((await auth.saveSignInMethod(null, form({ method: "face_id" }))).error).toMatch(/Face ID/);
    expect((await auth.saveSignInMethod(null, form({ method: "app" }))).error).toMatch(/2-Step/);
    expect((await auth.saveSignInMethod(null, form({ method: "bogus" }))).error).toBeTruthy();
  });

  it("Face ID only refuses a password alone, and falls back if the device is removed", async () => {
    await d.db
      .insert(d.s.passkeys)
      .values({ id: "pk-admin", personId: d.admin.id, publicKey: "k", deviceName: "Phone", createdAt: "2026-11-30 00:00:00" });
    await signInAs(d.admin.id);
    expect((await auth.saveSignInMethod(null, form({ method: "face_id" }))).ok).toBe("Saved.");
    await signInAs(null);
    const r = await auth.signInWithPassword(null, form({ email: "ada@example.edu", password: PASSWORD }));
    expect(r.error).toMatch(/Face ID/);
    await d.db.delete(d.s.passkeys).where(eq(d.s.passkeys.id, "pk-admin"));
    const { effectiveSignInMethod } = await import("@/lib/auth");
    expect(await effectiveSignInMethod(d.admin.id)).toBe("email");
  });

  it("employees can't use it", async () => {
    await signInAs(d.ann.id);
    expect((await auth.saveSignInMethod(null, form({ method: "email" }))).error).toBeTruthy();
  });
});
