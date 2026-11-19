import { beforeAll, describe, expect, it, vi } from "vitest";
import { form, jar, redirectOf, seedDepartment, signInAs } from "./harness";

// Security review (2026-11-18): administrators and schedulers who sign in with a password then enter an emailed code.

const sent: { to: string | null; text: string }[] = [];
vi.mock("@/lib/email", () => ({
  emailConfigured: () => true,
  sendEmail: async (to: string | null, _subject: string, text: string) => {
    sent.push({ to, text });
    return true;
  },
}));

let d: Awaited<ReturnType<typeof seedDepartment>>;
let auth: typeof import("@/app/auth-actions");
let actions: typeof import("@/app/actions");

beforeAll(async () => {
  d = await seedDepartment();
  auth = await import("@/app/auth-actions");
  actions = await import("@/app/actions");
  const { hashPassword } = await import("@/lib/auth");
  const hash = await hashPassword("rightPassword2026");
  await d.db.insert(d.s.passwords).values([
    { personId: d.admin.id, hash, setAt: "2026-11-01 00:00:00" },
    { personId: d.ann.id, hash, setAt: "2026-11-01 00:00:00" },
  ]);
});

describe("second step for administrators", () => {
  it("emails a code after the password, and signs in only with it", async () => {
    await signInAs(null);
    const r = await auth.signInWithPassword(null, form({ email: "ada@example.edu", password: "rightPassword2026" }));
    expect(r.mfa?.email).toBe("ada@example.edu");
    expect(jar.has("crew_session")).toBe(false);
    const code = /code is (\d{6})/.exec(sent.at(-1)!.text)![1];
    expect(sent.at(-1)!.to).toBe("ada@example.edu");
    expect(await redirectOf(actions.verifySignInCode(null, form({ email: "ada@example.edu", code, next: "/staff" })))).toBe(
      "/welcome?next=%2Fstaff",
    );
    expect(jar.has("crew_session")).toBe(true);
  });

  it("employees sign in with the password alone", async () => {
    await signInAs(null);
    expect(await redirectOf(auth.signInWithPassword(null, form({ email: "ann@example.edu", password: "rightPassword2026" })))).toMatch(
      /^\/welcome/,
    );
  });
});
