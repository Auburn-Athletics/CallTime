"use server";

import { rules } from "@/lib/rules";
import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { people, loginCodes, passwords } from "@/db/schema";
import { audit } from "@/lib/audit";
import { sendEmail } from "@/lib/email";
import { currentPerson } from "@/lib/session";
import { SESSION_COOKIE } from "@/lib/session-token";
import { activeStaffByEmail, endAllSessions, markCodeSignIn, safeNext, startSession } from "@/lib/auth";
import { timingSafeEqual } from "node:crypto";
import { hashCode, issueCode, minutesFromNow } from "@/lib/sign-in-codes";
import { nowLocal } from "@/lib/time";
import { allowFromAddress, allowHit } from "@/lib/rate-limit";
import { isUniqueViolation } from "@/lib/db-errors";
import { hasTwoStep, startSecondStep } from "@/lib/two-step";

import { savePhoto, personFields, emailTaken, EMAIL_TAKEN } from "./shared";

export type SignInState = { step: "email" | "code" | "app"; email?: string; error?: string; info?: string; testCode?: string } | null;

const MAX_CODE_ATTEMPTS = 5;
const MAX_CODES_PER_15_MIN = 5;
/** Wrong codes allowed for one account in a day; then emailed codes stop until tomorrow and the administrators are told (2026-10-22). */
const MAX_WRONG_CODES_PER_DAY = 20;
/**
 * One answer for every code that doesn't sign in (security review, 2026-11-18): wrong, expired, tried too
 * often, or an email that isn't on staff, so the answers don't tell anyone which emails are.
 */
const CODE_FAILED = "That code isn't right, or it expired or was tried too many times. Check the email, or ask for a new code.";
const TOO_MANY_CODES = "Too many codes asked for. Wait a few minutes, then try again.";

/** Wrong codes typed for this person in the last 24 hours (each try counts, less the one that worked). */
async function wrongCodesToday(personId: number) {
  const db = await getDb();
  const [row] = await db
    .select({ wrong: sql<number>`coalesce(sum(${loginCodes.attempts}), 0) - count(${loginCodes.usedAt})` })
    .from(loginCodes)
    .where(and(eq(loginCodes.personId, personId), gt(loginCodes.createdAt, minutesFromNow(-24 * 60))));
  return Number(row?.wrong ?? 0);
}

/** Tells the administrators once that someone kept guessing an account's sign-in code. */
async function warnAdminsAboutGuessing(person: { id: number; firstName: string; lastName: string; email: string | null }) {
  await audit(
    "signin.locked",
    `Emailed sign-in codes stopped for today for ${person.firstName} ${person.lastName}: too many wrong codes.`,
    { personId: person.id },
    null,
  );
  const db = await getDb();
  const admins = await db
    .select({ email: people.email })
    .from(people)
    .where(and(eq(people.role, "admin"), eq(people.active, true)));
  await Promise.all(
    admins.map((a) =>
      sendEmail(
        a.email,
        "Sign-in codes stopped for an account",
        `Someone typed ${MAX_WRONG_CODES_PER_DAY} wrong sign-in codes for ${person.firstName} ${person.lastName} (${person.email}) today, so emailed codes for that account are stopped until tomorrow. Their password and Face ID still work.\n\nIf ${person.firstName} wasn't trying to sign in, someone may be trying to get into the account.`,
      ),
    ),
  );
}

/**
 * Step 1 of signing in: emails a 6-digit code to an active staff member. When
 * email isn't set up and SIGN_IN_TEST_CODES=1, the code is shown on screen
 * instead, for testing (never on a live site: src/lib/sign-in-codes.ts).
 */
export async function requestSignInCode(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { step: "email", error: "Enter your email." };
  // Besides the per-email limit below, one address can't ask for codes for lots of emails (2026-10-25).
  if (!(await allowFromAddress("sign-in-code", 30, 3600, { failClosed: true })))
    return { step: "email", error: "Too many codes asked for from here. Wait a while, then try again." };
  // Counted per email whether or not it's on staff, so the limit doesn't tell anyone which emails are.
  if (!(await allowHit(`sign-in-code-email:${hashCode(email)}`, MAX_CODES_PER_15_MIN, 900, { failClosed: true })))
    return { step: "code", email, error: TOO_MANY_CODES };
  const sent: SignInState = {
    step: "code",
    email,
    info: `If ${email} is on staff, a sign-in code is on its way. It works for ${rules().codeMinutes} minutes.`,
  };
  const db = await getDb();
  const person = (await activeStaffByEmail(email)) ?? (await firstAdmin(email));
  if (!person) return sent;

  const recent = await db
    .select({ id: loginCodes.id })
    .from(loginCodes)
    .where(and(eq(loginCodes.personId, person.id), gt(loginCodes.createdAt, minutesFromNow(-15))));
  if (recent.length >= MAX_CODES_PER_15_MIN) return { step: "code", email, error: TOO_MANY_CODES };
  // Codes stopped for today (someone kept guessing): the answer looks the same, and the administrators were told.
  if ((await wrongCodesToday(person.id)) >= MAX_WRONG_CODES_PER_DAY) return sent;

  const { emailed, testCode } = await issueCode(person);
  if (testCode) return { ...sent, testCode };
  if (!emailed) return { step: "email", error: "The code couldn't be emailed. Ask an administrator to check the email setup." };
  return sent;
}

/**
 * A brand-new department has nobody to sign in as. ADMIN_EMAIL names the
 * first administrator: while there is no active administrator, signing in
 * with that email creates their profile (they fill in the rest on Profile).
 * It's the only way anyone becomes an administrator without another one
 * making them one (security review, 2026-11-18).
 */
async function firstAdmin(email: string) {
  if (!process.env.ADMIN_EMAIL || email !== process.env.ADMIN_EMAIL.trim().toLowerCase()) return undefined;
  const db = await getDb();
  const [anyAdmin] = await db
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.role, "admin"), eq(people.active, true)))
    .limit(1);
  if (anyAdmin) return undefined;
  const [first = "Admin", last = ""] = email
    .split("@")[0]
    .split(/[._-]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  // Someone (deleted or disabled) may already have the email: they become the administrator.
  const [existing] = await db
    .select()
    .from(people)
    .where(and(sql`lower(${people.email}) = ${email}`, isNull(people.removedAt)))
    .limit(1);
  if (existing) {
    const [person] = await db.update(people).set({ role: "admin", approved: true, active: true }).where(eq(people.id, existing.id)).returning();
    return person;
  }
  const [person] = await db
    .insert(people)
    .values({ firstName: first, lastName: last || "Admin", email, role: "admin", approved: true, active: true })
    .returning();
  return person;
}

/** Step 2: checks the code, then signs the person in and goes to `next`. */
export async function verifySignInCode(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const code = String(form.get("code") ?? "").replace(/\D/g, "");
  const again = (error: string): SignInState => ({ step: "code", email, error });
  if (code.length !== 6) return again("Enter the 6-digit code from the email.");
  if (!(await allowFromAddress("sign-in-check", 60, 3600, { failClosed: true })))
    return again("Too many tries from here. Wait a while, then try again.");
  const db = await getDb();
  const person = await activeStaffByEmail(email);
  if (!person) return again(CODE_FAILED);
  const [latest] = await db
    .select()
    .from(loginCodes)
    .where(and(eq(loginCodes.personId, person.id), isNull(loginCodes.usedAt), isNull(loginCodes.newEmail), gt(loginCodes.expiresAt, nowLocal())))
    .orderBy(desc(loginCodes.id))
    .limit(1);
  if (!latest || latest.attempts >= MAX_CODE_ATTEMPTS) return again(CODE_FAILED);
  const wrongBefore = await wrongCodesToday(person.id);
  if (wrongBefore >= MAX_WRONG_CODES_PER_DAY) return again(CODE_FAILED);
  // Each try is counted before the code is checked, in one step, so guesses sent all at once still stop at the limit.
  const [tried] = await db
    .update(loginCodes)
    .set({ attempts: sql`${loginCodes.attempts} + 1` })
    .where(and(eq(loginCodes.id, latest.id), lt(loginCodes.attempts, MAX_CODE_ATTEMPTS), isNull(loginCodes.usedAt)))
    .returning({ attempts: loginCodes.attempts });
  if (!tried) return again(CODE_FAILED);
  const ok = timingSafeEqual(Buffer.from(latest.codeHash), Buffer.from(hashCode(code)));
  if (!ok) {
    if (wrongBefore + 1 === MAX_WRONG_CODES_PER_DAY) await warnAdminsAboutGuessing(person);
    return again(CODE_FAILED);
  }
  // A code signs in once.
  const [used] = await db
    .update(loginCodes)
    .set({ usedAt: nowLocal() })
    .where(and(eq(loginCodes.id, latest.id), isNull(loginCodes.usedAt)))
    .returning({ id: loginCodes.id });
  if (!used) return again(CODE_FAILED);
  // 2-Step Sign-In is on (Jake, 2026-11-20): the emailed code alone isn't enough, the authenticator app's code comes next.
  if (await hasTwoStep(person.id)) {
    await startSecondStep(person.id, form.get("reset") === "1" ? "reset" : "code");
    return { step: "app", email };
  }
  // Nobody becomes an administrator by signing in (security review, 2026-11-18): the first one comes from
  // ADMIN_EMAIL (firstAdmin above), and after that only an administrator makes another.
  await startSession(person.id);
  await markCodeSignIn(person.id);
  const to = safeNext(form.get("next"));
  // The first time they sign in, ask how they want to be notified.
  const then = person.notificationsSetAt ? to : `/welcome?next=${encodeURIComponent(to)}`;
  // No password yet (first sign-in), or they forgot it: make one first, then Face ID (Jake, 2026-10-21).
  const [saved] = await db.select({ personId: passwords.personId }).from(passwords).where(eq(passwords.personId, person.id));
  redirect(!saved || form.get("reset") === "1" ? `/set-password?next=${encodeURIComponent(then)}` : then);
}

export async function signOut() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/sign-in");
}

/** Profile › Sign-In › Sign Out Everywhere (security review, 2026-11-18): ends this person's sign-ins on every device, this one too. */
export async function signOutEverywhere() {
  const me = await currentPerson();
  if (me) {
    await endAllSessions(me.id);
    await audit("signin.everywhere", "Signed out on every device.");
  }
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/sign-in");
}

/**
 * The signed-in person updating what they gave at sign-up, and their photo.
 * Scheduler-only fields (notes, join date, positions) are left alone.
 * A new email only takes effect once they enter the code sent to it (security review, 2026-11-18):
 * the email is how they sign in, so whoever can change it could take the account.
 */
export async function updateMyProfile(form: FormData) {
  const me = await currentPerson();
  if (!me) redirect("/sign-in?next=/profile");
  // Employee type and Banner ID decide pay and Kronos: only an administrator changes them,
  // from Staff (walkthrough, 2026-11-13). A student who picked Full-time dropped off payroll.
  // A student with no Banner ID yet may fill it in once.
  if (me.role !== "admin") {
    form.set("type", me.type);
    form.set("employeeTypeId", me.employeeTypeId == null ? "" : String(me.employeeTypeId));
    if (me.bannerId) form.set("bannerId", me.bannerId);
  }
  const { notes, joinedOn, email, ...data } = await personFields(form);
  void notes;
  void joinedOn;
  const newEmail = email.trim().toLowerCase();
  const changing = newEmail !== (me.email ?? "").trim().toLowerCase();
  if (changing && (await emailTaken(newEmail, me.id))) redirect("/profile?email=taken#email");
  const db = await getDb();
  // Show My Birthday is the person's own choice, made only here (privacy page, Birthdays).
  await db
    .update(people)
    .set({ ...data, showBirthday: form.get("showBirthday") === "on" })
    .where(eq(people.id, me.id));
  await savePhoto(me.id, form);
  revalidatePath("/", "layout");
  if (!changing) redirect("/profile?saved=1");
  if (!(await allowHit(`email-change:${me.id}`, MAX_CODES_PER_15_MIN, 900, { failClosed: true }))) redirect("/profile?saved=1&email=busy");
  const { emailed, testCode } = await issueCode(me, newEmail);
  if (!emailed && !testCode) redirect("/profile?saved=1&email=failed");
  redirect(`/profile?saved=1&email=sent${testCode ? `&code=${testCode}` : ""}#email`);
}

type EmailChangeState = { error?: string; ok?: string } | null;

/** Profile: the code sent to the new email. Once it's right, the new email is theirs. */
export async function confirmEmailChange(_prev: EmailChangeState, form: FormData): Promise<EmailChangeState> {
  const me = await currentPerson();
  if (!me) return { error: "Sign in again." };
  const code = String(form.get("code") ?? "").replace(/\D/g, "");
  if (code.length !== 6) return { error: "Enter the 6-digit code from the email." };
  const db = await getDb();
  const [latest] = await db
    .select()
    .from(loginCodes)
    .where(
      and(
        eq(loginCodes.personId, me.id),
        isNull(loginCodes.usedAt),
        sql`${loginCodes.newEmail} is not null`,
        gt(loginCodes.expiresAt, nowLocal()),
        lt(loginCodes.attempts, MAX_CODE_ATTEMPTS),
      ),
    )
    .orderBy(desc(loginCodes.id))
    .limit(1);
  if (!latest?.newEmail) return { error: "That code expired. Save your new email again for a new one." };
  const [tried] = await db
    .update(loginCodes)
    .set({ attempts: sql`${loginCodes.attempts} + 1` })
    .where(and(eq(loginCodes.id, latest.id), lt(loginCodes.attempts, MAX_CODE_ATTEMPTS), isNull(loginCodes.usedAt)))
    .returning({ attempts: loginCodes.attempts });
  if (!tried || !timingSafeEqual(Buffer.from(latest.codeHash), Buffer.from(hashCode(code))))
    return { error: "That code isn't right. Check the email and try again." };
  const [used] = await db
    .update(loginCodes)
    .set({ usedAt: nowLocal() })
    .where(and(eq(loginCodes.id, latest.id), isNull(loginCodes.usedAt)))
    .returning({ id: loginCodes.id });
  if (!used) return { error: "That code was already used." };
  if (await emailTaken(latest.newEmail, me.id)) return { error: EMAIL_TAKEN };
  try {
    await db.update(people).set({ email: latest.newEmail }).where(eq(people.id, me.id));
  } catch (error) {
    if (isUniqueViolation(error)) return { error: EMAIL_TAKEN };
    throw error;
  }
  await audit("person.email", `Changed their email from ${me.email ?? "none"} to ${latest.newEmail} (confirmed with a code).`, { personId: me.id });
  // The old email no longer signs in: warn it, in case this wasn't them.
  if (me.email)
    await sendEmail(
      me.email,
      "Your CallTime email was changed",
      `The email on your CallTime profile is now ${latest.newEmail}. If you didn't do this, tell an administrator right away.`,
    );
  revalidatePath("/", "layout");
  return { ok: `Your email is now ${latest.newEmail}.` };
}
