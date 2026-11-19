import { beforeAll, describe, expect, it, vi } from "vitest";
import { form, jar, redirectOf, seedDepartment, signInAs } from "./harness";

// Passwords and Face ID (Jake, 2026-10-21).

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let auth: typeof import("@/app/auth-actions");

// The breach check (Have I Been Pwned) answers "not found" here, with no network.
vi.stubGlobal("fetch", async () => new Response("0000000000000000000000000000000000A:0\n", { status: 200 }));

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  auth = await import("@/app/auth-actions");
});

async function codeSignIn(email: string, extra: Record<string, string> = {}) {
  process.env.SIGN_IN_TEST_CODES = "1";
  await signInAs(null);
  const sent = await actions.requestSignInCode(null, form({ email }));
  const to = await redirectOf(actions.verifySignInCode(null, form({ email, code: sent!.testCode!, ...extra })));
  delete process.env.SIGN_IN_TEST_CODES;
  return to;
}

describe("passwords", () => {
  it("asks for a password after the first emailed-code sign-in, then signs in with it", async () => {
    expect(await codeSignIn("cal@example.edu")).toBe("/set-password?next=%2Fwelcome%3Fnext%3D%252F");
    expect((await auth.setPassword(null, form({ password: "short", confirm: "short" }))).error).toMatch(/at least 12/);
    expect((await auth.setPassword(null, form({ password: "goTigers2026", confirm: "goTigers2027" }))).error).toMatch(/match/);
    expect((await auth.setPassword(null, form({ password: "goTigers2026", confirm: "goTigers2026" }))).ok).toBe("Password saved.");
    // Changing it later needs the current one.
    expect((await auth.setPassword(null, form({ password: "warEagle!!2026", confirm: "warEagle!!2026" }))).error).toMatch(/current password/);
    expect((await auth.setPassword(null, form({ current: "goTigers2026", password: "warEagle!!2026", confirm: "warEagle!!2026" }))).ok).toBe(
      "Password changed.",
    );

    await signInAs(null);
    expect((await auth.signInWithPassword(null, form({ email: "cal@example.edu", password: "goTigers2026" }))).error).toMatch(/don't match/);
    expect(await redirectOf(auth.signInWithPassword(null, form({ email: "CAL@example.edu", password: "warEagle!!2026", next: "/schedule" })))).toBe(
      "/welcome?next=%2Fschedule",
    );
    const { readSessionToken, SESSION_COOKIE } = await import("@/lib/session-token");
    expect(readSessionToken(jar.get(SESSION_COOKIE))).toBe(d.cal.id);

    // With a password, an emailed code (forgot password) offers a new one.
    expect(await codeSignIn("cal@example.edu", { reset: "1" })).toMatch(/^\/set-password/);
    expect((await auth.setPassword(null, form({ password: "newPass12345", confirm: "newPass12345" }))).ok).toBe("Password changed.");
  });

  it("stops password guessing at five wrong tries, but the emailed code still works", async () => {
    await codeSignIn("ben@example.edu");
    await auth.setPassword(null, form({ password: "benPass12345", confirm: "benPass12345" }));
    await signInAs(null);
    const tries = await Promise.all(
      Array.from({ length: 7 }, () => auth.signInWithPassword(null, form({ email: "ben@example.edu", password: "nope12345678" }))),
    );
    expect(tries.some((t) => /Too many/.test(t.error ?? ""))).toBe(true);
    expect((await auth.signInWithPassword(null, form({ email: "ben@example.edu", password: "benPass12345" }))).error).toMatch(/Too many/);
    expect(await codeSignIn("ben@example.edu")).toMatch(/^\/welcome/);
  });

  it("never signs in someone who isn't active", async () => {
    const { eq } = await import("drizzle-orm");
    await d.db.update(d.s.people).set({ active: false }).where(eq(d.s.people.id, d.cal.id));
    await signInAs(null);
    expect((await auth.signInWithPassword(null, form({ email: "cal@example.edu", password: "newPass12345" }))).error).toMatch(/don't match/);
    await d.db.update(d.s.people).set({ active: true }).where(eq(d.s.people.id, d.cal.id));
  });
});

describe("Face ID (passkeys)", () => {
  it("only offers to turn it on when signed in, and needs a fresh challenge to sign in", async () => {
    await signInAs(null);
    expect((await auth.passkeyRegistrationOptions()).error).toBeTruthy();
    await signInAs(d.ann.id);
    const { options } = await auth.passkeyRegistrationOptions();
    expect(options?.rp).toEqual({ name: "CallTime", id: "localhost" });
    expect(options?.authenticatorSelection?.residentKey).toBe("required");
    expect(jar.has("crew_passkey_challenge")).toBe(true);

    await signInAs(null);
    const fake = { id: "abc", rawId: "abc", type: "public-key", response: {}, clientExtensionResults: {} } as never;
    jar.delete("crew_passkey_challenge");
    expect((await auth.signInWithPasskey(fake)).error).toMatch(/too long/);
    await auth.passkeySignInOptions();
    expect((await auth.signInWithPasskey(fake)).error).toMatch(/isn't set up/);
  });
});
