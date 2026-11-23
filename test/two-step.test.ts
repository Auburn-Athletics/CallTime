import { beforeAll, describe, expect, it, vi } from "vitest";
import { form, jar, redirectOf, seedDepartment, signInAs } from "./harness";

// 2-Step Sign-In with an authenticator app (Jake, 2026-11-20).

const sent: { to: string | null; subject: string; text: string }[] = [];
vi.mock("@/lib/email", () => ({
  emailConfigured: () => true,
  sendEmail: async (to: string | null, subject: string, text: string) => {
    sent.push({ to, subject, text });
    return true;
  },
}));

let d: Awaited<ReturnType<typeof seedDepartment>>;
let auth: typeof import("@/app/auth-actions");
let actions: typeof import("@/app/actions");
let totp: typeof import("@/lib/totp");

const PASSWORD = "rightPassword2026";

beforeAll(async () => {
  d = await seedDepartment();
  auth = await import("@/app/auth-actions");
  actions = await import("@/app/actions");
  totp = await import("@/lib/totp");
  const { hashPassword } = await import("@/lib/auth");
  const hash = await hashPassword(PASSWORD);
  await d.db.insert(d.s.passwords).values([
    { personId: d.admin.id, hash, setAt: "2026-11-01 00:00:00" },
    { personId: d.ann.id, hash, setAt: "2026-11-01 00:00:00" },
  ]);
});

describe("authenticator codes (RFC 6238)", () => {
  // The RFC's test secret, "12345678901234567890" in base32; its 8-digit answers end in these 6 digits.
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  it("matches the RFC's test values", () => {
    expect(totp.totpCode(secret, totp.stepAt(59_000))).toBe("287082");
    expect(totp.totpCode(secret, totp.stepAt(1_111_111_109_000))).toBe("081804");
    expect(totp.base32Encode(totp.base32Decode(secret))).toBe(secret);
  });
  it("takes a code one step either side, and never one already used", () => {
    const now = 1_111_111_109_000;
    const step = totp.stepAt(now);
    expect(totp.matchTotp(secret, totp.totpCode(secret, step - 1), 0, now)).toBe(step - 1);
    expect(totp.matchTotp(secret, totp.totpCode(secret, step + 1), 0, now)).toBe(step + 1);
    expect(totp.matchTotp(secret, totp.totpCode(secret, step + 2), 0, now)).toBeNull();
    expect(totp.matchTotp(secret, totp.totpCode(secret, step), step, now)).toBeNull();
  });
  it("backup codes are ten letters and digits, hashed the same however they're typed", () => {
    const [code] = totp.newBackupCodes(1);
    expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(totp.hashBackupCode(code.toLowerCase().replace("-", " "))).toBe(totp.hashBackupCode(code));
  });
});

/** Turns 2-step on for whoever is signed in, as Profile does, and returns the app's secret and the backup codes. */
async function turnOn() {
  const setup = await actions.beginTwoStepSetup();
  expect(setup.qrSvg).toContain("<svg");
  expect(setup.uri).toMatch(/^otpauth:\/\/totp\/CallTime/);
  const secret = setup.secret!.replace(/\s/g, "");
  const step = totp.stepAt(Date.now());
  const r = await actions.confirmTwoStepSetup(null, form({ code: totp.totpCode(secret, step - 1) }));
  expect(r.backupCodes).toHaveLength(10);
  return { secret, backupCodes: r.backupCodes!, lastStep: step - 1 };
}

describe("2-step sign-in", () => {
  let admin: Awaited<ReturnType<typeof turnOn>>;

  it("a wrong setup code doesn't turn it on", async () => {
    await signInAs(d.admin.id);
    await actions.beginTwoStepSetup();
    expect((await actions.confirmTwoStepSetup(null, form({ code: "000000" }))).error).toBeTruthy();
    const { twoStepStatus } = await import("@/lib/two-step");
    expect((await twoStepStatus(d.admin.id)).on).toBe(false);
  });

  it("turning it on keeps this sign-in, ends the others, and emails the person", async () => {
    await signInAs(d.admin.id);
    admin = await turnOn();
    expect(jar.has("crew_session")).toBe(true);
    expect(sent.at(-1)!.subject).toBe("2-step sign-in is on");
    const { sessionPerson } = await import("@/lib/session");
    expect((await sessionPerson())?.id).toBe(d.admin.id);
  });

  it("after the password it asks for the app's code (not an emailed one), and signs in only with it", async () => {
    await signInAs(null);
    const before = sent.length;
    const r = await auth.signInWithPassword(null, form({ email: "ada@example.edu", password: PASSWORD }));
    expect(r.twoStep).toBe(true);
    expect(r.mfa).toBeUndefined();
    expect(sent.length).toBe(before);
    expect(jar.has("crew_session")).toBe(false);

    expect((await actions.finishSecondStep(null, form({ code: "123456" }))).error).toMatch(/isn't right/);
    expect(jar.has("crew_session")).toBe(false);

    const step = totp.stepAt(Date.now());
    expect(await redirectOf(actions.finishSecondStep(null, form({ code: totp.totpCode(admin.secret, step), next: "/staff" })))).toBe(
      "/welcome?next=%2Fstaff",
    );
    expect(jar.has("crew_session")).toBe(true);
    expect(jar.has("crew_two_step")).toBe(false);
  });

  it("the same app code can't be used twice", async () => {
    await signInAs(null);
    await auth.signInWithPassword(null, form({ email: "ada@example.edu", password: PASSWORD }));
    const step = totp.stepAt(Date.now());
    expect((await actions.finishSecondStep(null, form({ code: totp.totpCode(admin.secret, step) }))).error).toBeTruthy();
  });

  it("the second step needs the first: no cookie, no sign-in", async () => {
    await signInAs(null);
    jar.delete("crew_two_step");
    const step = totp.stepAt(Date.now());
    expect((await actions.finishSecondStep(null, form({ code: totp.totpCode(admin.secret, step + 1) }))).error).toMatch(/Start over/);
    expect(jar.has("crew_session")).toBe(false);
  });

  it("an emailed code alone isn't enough either; a backup code works once and the person is told", async () => {
    await signInAs(null);
    await actions.requestSignInCode(null, form({ email: "ada@example.edu" }));
    const code = /code is (\d{6})/.exec(sent.at(-1)!.text)![1];
    const r = await actions.verifySignInCode(null, form({ email: "ada@example.edu", code, next: "/" }));
    expect(r?.step).toBe("app");
    expect(jar.has("crew_session")).toBe(false);

    const backup = admin.backupCodes[0];
    expect(await redirectOf(actions.finishSecondStep(null, form({ code: backup.toLowerCase(), next: "/" })))).toBe("/welcome?next=%2F");
    expect(jar.has("crew_session")).toBe(true);
    expect(sent.at(-1)!.subject).toBe("A CallTime backup code was used");
    expect(sent.at(-1)!.text).toContain("You have 9 left");

    await signInAs(null);
    await auth.signInWithPassword(null, form({ email: "ada@example.edu", password: PASSWORD }));
    expect((await actions.finishSecondStep(null, form({ code: backup }))).error).toBeTruthy();
  });

  it("employees without it still sign in with the password alone", async () => {
    await signInAs(null);
    expect(await redirectOf(auth.signInWithPassword(null, form({ email: "ann@example.edu", password: PASSWORD })))).toMatch(/^\/welcome/);
  });

  it("an employee who turns it on is asked for the code too", async () => {
    await signInAs(d.ann.id);
    const ann = await turnOn();
    await signInAs(null);
    const r = await auth.signInWithPassword(null, form({ email: "ann@example.edu", password: PASSWORD }));
    expect(r.twoStep).toBe(true);
    // Turning it off needs a code as well.
    await signInAs(d.ann.id);
    expect((await actions.turnOffTwoStep(null, form({ code: "999999" }))).error).toBeTruthy();
    const step = totp.stepAt(Date.now());
    expect((await actions.turnOffTwoStep(null, form({ code: totp.totpCode(ann.secret, step + 1) }))).ok).toBeTruthy();
    await signInAs(null);
    expect(await redirectOf(auth.signInWithPassword(null, form({ email: "ann@example.edu", password: PASSWORD })))).toMatch(/^\/welcome/);
  });

  it("only an administrator can turn someone else's off, and it signs them out everywhere", async () => {
    await signInAs(d.ann.id);
    await turnOn();
    await signInAs(d.sched.id);
    await expect(actions.resetTwoStep(form({ id: d.ann.id }))).rejects.toThrow();
    const { eq } = await import("drizzle-orm");
    const version = async () => (await d.db.select({ v: d.s.people.sessionVersion }).from(d.s.people).where(eq(d.s.people.id, d.ann.id)))[0].v;
    const before = await version();
    await signInAs(d.admin.id);
    await actions.resetTwoStep(form({ id: d.ann.id }));
    expect(await version()).toBe(before + 1);
    const { twoStepStatus } = await import("@/lib/two-step");
    expect((await twoStepStatus(d.ann.id)).on).toBe(false);
    expect(sent.at(-1)!.subject).toBe("Your 2-step sign-in was turned off");
    // An administrator's own needs a code, from Profile.
    await actions.resetTwoStep(form({ id: d.admin.id }));
    expect((await twoStepStatus(d.admin.id)).on).toBe(true);
  });
});
