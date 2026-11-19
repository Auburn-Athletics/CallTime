"use server";

import { rules } from "@/lib/rules";
import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { people, loginCodes, passwords } from "@/db/schema";
import { audit } from "@/lib/audit";
import { emailConfigured, sendEmail } from "@/lib/email";
import { currentPerson } from "@/lib/session";
import { SESSION_COOKIE } from "@/lib/session-token";
import { markCodeSignIn, safeNext, startSession } from "@/lib/auth";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { nowLocal, toDate, toLocal } from "@/lib/time";
import { allowFromAddress } from "@/lib/rate-limit";

import { savePhoto, personFields } from "./shared";

export type SignInState = { step: "email" | "code"; email?: string; error?: string; info?: string; testCode?: string } | null;

const MAX_CODE_ATTEMPTS = 5;
const MAX_CODES_PER_15_MIN = 5;
/** Wrong codes allowed for one account in a day; then emailed codes stop until tomorrow and the administrators are told (2026-10-22). */
const MAX_WRONG_CODES_PER_DAY = 20;
const TOO_MANY_WRONG = "Too many wrong codes were tried for this account today. Sign in with your password, or try again tomorrow.";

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

const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");
const minutesFromNow = (m: number) => toLocal(new Date(toDate(nowLocal()).getTime() + m * 60_000));

/**
 * Step 1 of signing in: emails a 6-digit code to an active staff member. When
 * email isn't set up and SIGN_IN_TEST_CODES=1, the code is shown on screen
 * instead, for testing.
 */
export async function requestSignInCode(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { step: "email", error: "Enter your email." };
  // Besides the per-person limit below, one address can't ask for codes for lots of emails (2026-10-25).
  if (!(await allowFromAddress("sign-in-code", 30, 3600)))
    return { step: "email", error: "Too many codes asked for from here. Wait a while, then try again." };
  const sent: SignInState = {
    step: "code",
    email,
    info: `If ${email} is on staff, a sign-in code is on its way. It works for ${rules().codeMinutes} minutes.`,
  };
  const db = await getDb();
  const person = (await staffByEmail(email)) ?? (await firstAdmin(email));
  if (!person) return sent;

  const recent = await db
    .select({ id: loginCodes.id })
    .from(loginCodes)
    .where(and(eq(loginCodes.personId, person.id), gt(loginCodes.createdAt, minutesFromNow(-15))));
  if (recent.length >= MAX_CODES_PER_15_MIN) return { step: "code", email, error: "Too many codes asked for. Wait a few minutes, then try again." };
  if ((await wrongCodesToday(person.id)) >= MAX_WRONG_CODES_PER_DAY) return { step: "email", email, error: TOO_MANY_WRONG };

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db
    .insert(loginCodes)
    .values({ personId: person.id, codeHash: hashCode(code), expiresAt: minutesFromNow(rules().codeMinutes), createdAt: nowLocal() });
  const emailed = await sendEmail(
    person.email,
    `Your CallTime code: ${code}`,
    `Your sign-in code is ${code}. It works for ${rules().codeMinutes} minutes.\n\nIf you didn't ask for it, you can ignore this email.`,
  );
  if (!emailed && !emailConfigured() && process.env.SIGN_IN_TEST_CODES === "1") return { ...sent, testCode: code };
  if (!emailed) return { step: "email", error: "The code couldn't be emailed. Ask an administrator to check the email setup." };
  return sent;
}

/** The approved, active staff member with this email (any capitals), if there is one. */
async function staffByEmail(email: string) {
  const db = await getDb();
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.approved, true), eq(people.active, true), sql`lower(${people.email}) = ${email}`))
    .orderBy(people.id)
    .limit(1);
  return person;
}

/**
 * A brand-new department has nobody to sign in as. ADMIN_EMAIL names the
 * first administrator: while there is no active administrator, signing in
 * with that email creates their profile (they fill in the rest on Profile).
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
  if (!(await allowFromAddress("sign-in-check", 60, 3600))) return again("Too many tries from here. Wait a while, then try again.");
  const db = await getDb();
  const person = await staffByEmail(email);
  if (!person) return again("That code isn't right, or it expired. Ask for a new one.");
  const [latest] = await db
    .select()
    .from(loginCodes)
    .where(and(eq(loginCodes.personId, person.id), isNull(loginCodes.usedAt), gt(loginCodes.expiresAt, nowLocal())))
    .orderBy(desc(loginCodes.id))
    .limit(1);
  if (!latest || latest.attempts >= MAX_CODE_ATTEMPTS) return again("That code isn't right, or it expired. Ask for a new one.");
  const wrongBefore = await wrongCodesToday(person.id);
  if (wrongBefore >= MAX_WRONG_CODES_PER_DAY) return again(TOO_MANY_WRONG);
  // Each try is counted before the code is checked, in one step, so guesses sent all at once still stop at the limit.
  const [tried] = await db
    .update(loginCodes)
    .set({ attempts: sql`${loginCodes.attempts} + 1` })
    .where(and(eq(loginCodes.id, latest.id), lt(loginCodes.attempts, MAX_CODE_ATTEMPTS), isNull(loginCodes.usedAt)))
    .returning({ attempts: loginCodes.attempts });
  if (!tried) return again("Too many tries. Ask for a new code.");
  const ok = timingSafeEqual(Buffer.from(latest.codeHash), Buffer.from(hashCode(code)));
  if (!ok) {
    if (wrongBefore + 1 === MAX_WRONG_CODES_PER_DAY) {
      await warnAdminsAboutGuessing(person);
      return again(TOO_MANY_WRONG);
    }
    return again(
      tried.attempts >= MAX_CODE_ATTEMPTS ? "Too many tries. Ask for a new code." : "That code isn't right. Check the email and try again.",
    );
  }
  // A code signs in once.
  const [used] = await db
    .update(loginCodes)
    .set({ usedAt: nowLocal() })
    .where(and(eq(loginCodes.id, latest.id), isNull(loginCodes.usedAt)))
    .returning({ id: loginCodes.id });
  if (!used) return again("That code was already used. Ask for a new one.");
  // A brand-new department has no administrator yet: the first person to sign in becomes one.
  const [anyAdmin] = await db
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.role, "admin"), eq(people.active, true)))
    .limit(1);
  if (!anyAdmin) await db.update(people).set({ role: "admin" }).where(eq(people.id, person.id));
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

/**
 * The signed-in person updating what they gave at sign-up, and their photo.
 * Scheduler-only fields (notes, join date, positions) are left alone.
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
  const { notes, joinedOn, ...data } = await personFields(form);
  void notes;
  void joinedOn;
  const db = await getDb();
  // Show My Birthday is the person's own choice, made only here (privacy page, Birthdays).
  await db
    .update(people)
    .set({ ...data, showBirthday: form.get("showBirthday") === "on" })
    .where(eq(people.id, me.id));
  await savePhoto(me.id, form);
  revalidatePath("/", "layout");
  redirect("/profile?saved=1");
}
