"use server";

import { and, eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { getDb } from "@/db";
import { allowFromAddress, allowHit } from "@/lib/rate-limit";
import { passkeys, passwords, people } from "@/db/schema";
import { audit } from "@/lib/audit";
import {
  activeStaffByEmail,
  checkPassword,
  effectiveSignInMethod,
  clearCodeSignIn,
  deviceName,
  endAllSessions,
  hashPassword,
  passwordProblem,
  rememberChallenge,
  relyingParty,
  safeNext,
  signedInByCode,
  startSession,
  takeChallenge,
  timeWaster,
} from "@/lib/auth";
import { emailConfigured } from "@/lib/email";
import { pwnedCount } from "@/lib/pwned";
import { hashCode, issueCode } from "@/lib/sign-in-codes";
import { currentPerson } from "@/lib/session";
import { nowLocal, toDate, toLocal } from "@/lib/time";
import { rules } from "@/lib/rules";
import { hasTwoStep, startSecondStep } from "@/lib/two-step";

type Result = { error?: string; ok?: string };
/** A password sign-in that still needs the emailed code (administrators and schedulers). */
export type PasswordResult = Result & { mfa?: { email: string; info: string; testCode?: string }; twoStep?: boolean };

const WRONG = "That email and password don't match. First time signing in, or forgot your password? Email yourself a code instead.";
const locked = (minutes: number) => `Too many wrong passwords. Wait ${minutes} minutes, or email yourself a code to sign in now.`;

/** Where someone lands after signing in: the notification setup the first time, else where they were going. */
const landing = (person: { notificationsSetAt: string | null }, next: string) =>
  person.notificationsSetAt ? next : `/welcome?next=${encodeURIComponent(next)}`;

/**
 * Sign in with email and password. Security review (2026-11-18): an email that isn't on staff, or has no
 * password, gets the same answers, takes as long (a password is still checked) and locks after as many tries
 * as a real account, so none of it tells anyone which emails are on staff. Administrators and schedulers
 * then enter a code emailed to them before they're signed in.
 */
export async function signInWithPassword(_prev: PasswordResult | null, form: FormData): Promise<PasswordResult> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  // Each account locks after wrong passwords; this also stops one address guessing across many accounts (2026-10-25).
  if (!(await allowFromAddress("password", 30, 900, { failClosed: true })))
    return { error: "Too many tries from here. Wait 15 minutes, or email yourself a code." };
  const person = await activeStaffByEmail(email);
  const db = await getDb();
  const [saved] = person ? await db.select().from(passwords).where(eq(passwords.personId, person.id)) : [];
  const now = nowLocal();
  const { lockAttempts, lockMinutes } = rules();
  if (!person || !saved) {
    await checkPassword(password, await timeWaster());
    // Wrong tries for an email with no password are counted too, and lock the same way.
    const ok = await allowHit(`password-none:${hashCode(email)}`, lockAttempts - 1, lockMinutes * 60, { failClosed: true });
    return { error: ok ? WRONG : locked(lockMinutes) };
  }
  if (saved.lockedUntil && saved.lockedUntil > now) {
    await checkPassword(password, await timeWaster());
    return { error: locked(lockMinutes) };
  }
  if (!(await checkPassword(password, saved.hash))) {
    // Counted in one step, so guesses sent all at once still stop at the limit.
    const [row] = await db
      .update(passwords)
      .set({ failures: sql`${passwords.failures} + 1` })
      .where(eq(passwords.personId, saved.personId))
      .returning({ failures: passwords.failures });
    if (row.failures >= lockAttempts) {
      await db
        .update(passwords)
        .set({ failures: 0, lockedUntil: toLocal(new Date(toDate(now).getTime() + lockMinutes * 60_000)) })
        .where(eq(passwords.personId, saved.personId));
      return { error: locked(lockMinutes) };
    }
    return { error: WRONG };
  }
  await db.update(passwords).set({ failures: 0, lockedUntil: null }).where(eq(passwords.personId, person.id));
  // Face ID only (Jake, 2026-11-30): an administrator or scheduler who chose it signs in with Face ID, not a password.
  // "Email Me a Code" still works if the device is lost.
  if (person.role !== "employee" && (await effectiveSignInMethod(person.id)) === "face_id")
    return { error: "Your account signs in with Face ID. Use the Face ID button, or email yourself a code if you don't have that device." };
  // 2-Step Sign-In is on (Jake, 2026-11-20): the authenticator app's code next, instead of an emailed one.
  if (await hasTwoStep(person.id)) {
    await startSecondStep(person.id, "password");
    return { twoStep: true };
  }
  // Administrators and schedulers: a password alone isn't enough; the emailed code finishes signing in
  // (verifySignInCode). Face ID and Microsoft sign-in are strong on their own and skip this.
  if (person.role !== "employee") {
    if (emailConfigured()) {
      const { emailed, testCode } = await issueCode(person);
      if (!emailed && !testCode) return { error: "The sign-in code couldn't be emailed. Ask an administrator to check the email setup." };
      return { mfa: { email, info: `Almost there: we emailed a sign-in code to ${email}. It works for ${rules().codeMinutes} minutes.`, testCode } };
    }
    console.warn(`Email isn't set up, so ${person.role} ${person.id} signed in with a password alone (no emailed code).`);
  }
  await startSession(person.id);
  redirect(landing(person, safeNext(form.get("next"))));
}

/**
 * Makes or changes the signed-in person's password. Right after an emailed-code
 * sign-in no current password is needed (that's how a forgotten one is reset).
 * A new password signs them out everywhere else (security review, 2026-11-18).
 */
export async function setPassword(_prev: Result | null, form: FormData): Promise<Result> {
  const me = await currentPerson();
  if (!me) return { error: "Sign in again, then set your password." };
  const password = String(form.get("password") ?? "");
  const problem = passwordProblem(password, String(form.get("confirm") ?? ""), me.email, rules().passwordMin);
  if (problem) return { error: problem };
  const db = await getDb();
  const [saved] = await db.select().from(passwords).where(eq(passwords.personId, me.id));
  if (saved && !(await signedInByCode(me.id)) && !(await checkPassword(String(form.get("current") ?? ""), saved.hash)))
    return { error: "Your current password isn't right." };
  // Passwords already out in data breaches are the first ones tried (Have I Been Pwned, src/lib/pwned.ts).
  if (((await pwnedCount(password)) ?? 0) > 0)
    return { error: "That password has shown up in a data breach elsewhere, so it's easy to guess. Pick another." };
  const values = { hash: await hashPassword(password), setAt: nowLocal(), failures: 0, lockedUntil: null };
  await db
    .insert(passwords)
    .values({ personId: me.id, ...values })
    .onConflictDoUpdate({ target: passwords.personId, set: values });
  await clearCodeSignIn();
  await endAllSessions(me.id, { keepThisDevice: true });
  await audit(saved ? "password.changed" : "password.created", saved ? "Changed their password." : "Made a password.");
  return { ok: saved ? "Password changed." : "Password saved." };
}

/** Step 1 of turning on Face ID on this device: what the browser should make. */
export async function passkeyRegistrationOptions() {
  const me = await currentPerson();
  if (!me) return { error: "Sign in again, then turn on Face ID." };
  const { rpID } = await relyingParty();
  const db = await getDb();
  const mine = await db.select({ id: passkeys.id, transports: passkeys.transports }).from(passkeys).where(eq(passkeys.personId, me.id));
  const options = await generateRegistrationOptions({
    rpName: "CallTime",
    rpID,
    userName: me.email ?? `${me.firstName} ${me.lastName}`,
    userDisplayName: `${me.firstName} ${me.lastName}`,
    userID: new TextEncoder().encode(`calltime-${me.id}`),
    attestationType: "none",
    excludeCredentials: mine.map((k) => ({ id: k.id, transports: (k.transports ?? undefined) as AuthenticatorTransportFuture[] | undefined })),
    // Saved on the device (so sign-in doesn't need the email first), unlocked with Face ID, Touch ID or a fingerprint.
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  await rememberChallenge(options.challenge, me.id);
  return { options };
}

/** Step 2: saves the passkey the device made. */
export async function savePasskey(response: RegistrationResponseJSON): Promise<Result & { key?: { id: string; deviceName: string } }> {
  const me = await currentPerson();
  const expected = await takeChallenge();
  if (!me || !expected || expected.personId !== me.id) return { error: "That took too long. Try again." };
  const { rpID, origin } = await relyingParty();
  let verified;
  try {
    verified = await verifyRegistrationResponse({ response, expectedChallenge: expected.challenge, expectedOrigin: origin, expectedRPID: rpID });
  } catch (e) {
    console.error("Passkey registration failed:", e);
    return { error: "Face ID couldn't be turned on. Try again." };
  }
  if (!verified.verified) return { error: "Face ID couldn't be turned on. Try again." };
  const { credential } = verified.registrationInfo;
  const db = await getDb();
  const name = await deviceName();
  await db
    .insert(passkeys)
    .values({
      id: credential.id,
      personId: me.id,
      publicKey: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter,
      transports: credential.transports ?? null,
      deviceName: name,
      createdAt: nowLocal(),
    })
    .onConflictDoNothing();
  await audit("passkey.added", `Turned on Face ID / fingerprint sign-in on their ${name}.`);
  return { ok: `Face ID sign-in is on for this ${name}.`, key: { id: credential.id, deviceName: name } };
}

/** Sign in with Face ID, step 1: a challenge for any passkey saved on this device. */
export async function passkeySignInOptions() {
  const { rpID } = await relyingParty();
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  await rememberChallenge(options.challenge);
  return options;
}

/** Step 2: checks what the device signed, then signs that person in. */
export async function signInWithPasskey(response: AuthenticationResponseJSON, next?: string): Promise<{ error?: string; to?: string }> {
  const expected = await takeChallenge();
  // A challenge made to turn Face ID on (it names a person) can't be used to sign in.
  if (!expected || expected.personId) return { error: "That took too long. Try again." };
  const db = await getDb();
  const [row] = await db
    .select({ key: passkeys, person: people })
    .from(passkeys)
    .innerJoin(people, eq(people.id, passkeys.personId))
    .where(and(eq(passkeys.id, response.id), eq(people.active, true), eq(people.approved, true)));
  if (!row) return { error: "This device's Face ID isn't set up for CallTime anymore. Sign in with your password or an emailed code." };
  const { rpID, origin } = await relyingParty();
  let verified;
  try {
    verified = await verifyAuthenticationResponse({
      response,
      expectedChallenge: expected.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: row.key.id,
        publicKey: new Uint8Array(Buffer.from(row.key.publicKey, "base64url")),
        counter: row.key.counter,
        transports: (row.key.transports ?? undefined) as AuthenticatorTransportFuture[] | undefined,
      },
    });
  } catch (e) {
    console.error("Passkey sign-in failed:", e);
    return { error: "Face ID sign-in didn't work. Try again, or use your password." };
  }
  if (!verified.verified) return { error: "Face ID sign-in didn't work. Try again, or use your password." };
  await db.update(passkeys).set({ counter: verified.authenticationInfo.newCounter, lastUsedAt: nowLocal() }).where(eq(passkeys.id, row.key.id));
  await startSession(row.person.id);
  return { to: landing(row.person, safeNext(next)) };
}

/** Turns Face ID sign-in off for one of the signed-in person's devices. */
export async function removePasskey(id: string): Promise<Result> {
  const me = await currentPerson();
  if (!me) return { error: "Sign in again." };
  const db = await getDb();
  const [gone] = await db
    .delete(passkeys)
    .where(and(eq(passkeys.id, id), eq(passkeys.personId, me.id)))
    .returning();
  if (gone) {
    // A lost or stolen device's sign-in ends too; this device stays signed in (security review, 2026-11-18).
    await endAllSessions(me.id, { keepThisDevice: true });
    await audit("passkey.removed", `Turned off Face ID / fingerprint sign-in on their ${gone.deviceName}.`);
  }
  return { ok: "Removed." };
}

/**
 * Profile › Sign-In › How I Sign In (Jake, 2026-11-30): administrators and schedulers pick how they finish signing
 * in. Emailed code is the default; the app needs 2-Step Sign-In set up (it is on then); Face ID needs a device saved.
 */
export async function saveSignInMethod(_prev: Result | null, form: FormData): Promise<Result> {
  const me = await currentPerson();
  if (!me || me.role === "employee") return { error: "Sign in again, then try that." };
  const method = String(form.get("method") ?? "");
  if (method !== "email" && method !== "app" && method !== "face_id") return { error: "Pick one of the three." };
  const db = await getDb();
  if (method === "app" && !(await hasTwoStep(me.id))) return { error: "Set up 2-Step Sign-In below first, then pick this." };
  if (method === "email" && (await hasTwoStep(me.id)))
    return { error: "2-Step Sign-In is on, so the app's code is used. Turn it off below to go back to emailed codes." };
  if (method === "face_id") {
    const keys = await db.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.personId, me.id)).limit(1);
    if (keys.length === 0) return { error: "Turn on Face ID on this device below first, then pick this." };
  }
  await db.update(people).set({ signInMethod: method }).where(eq(people.id, me.id));
  await audit("signin.method", `Chose how to sign in: ${method}.`);
  return { ok: "Saved." };
}
