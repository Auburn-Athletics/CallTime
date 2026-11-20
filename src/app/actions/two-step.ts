"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import qrcode from "qrcode-generator";
import { z } from "zod";
import { getDb } from "@/db";
import { passwords, people, twoStep } from "@/db/schema";
import { audit } from "@/lib/audit";
import { endAllSessions, markCodeSignIn, safeNext, startSession } from "@/lib/auth";
import { requirePeopleHere } from "@/lib/department";
import { sendEmail } from "@/lib/email";
import { requireRole } from "@/lib/permissions";
import { allowFromAddress, allowHit } from "@/lib/rate-limit";
import { encryptSecret } from "@/lib/secret-box";
import { currentPerson } from "@/lib/session";
import { nowLocal } from "@/lib/time";
import { groupSecret, hashBackupCode, newBackupCodes, newTotpSecret, otpauthUri } from "@/lib/totp";
import { clearSecondStep, pendingSecondStep, spendSecondCode, twoStepStatus } from "@/lib/two-step";

// 2-Step Sign-In (Jake, 2026-11-20): see src/lib/two-step.ts.

type Result = { error?: string; ok?: string };
export type TwoStepSetup = Result & { secret?: string; uri?: string; qrSvg?: string };
export type BackupCodesResult = Result & { backupCodes?: string[] };

/** Wrong second-step codes allowed for one account in 15 minutes. */
const MAX_TRIES = 5;
const WRONG = "That code isn't right. Type the 6-digit code your authenticator app shows now, or one of your backup codes.";

const notify = (to: string | null, subject: string, text: string) =>
  sendEmail(to, subject, `${text}\n\nIf this wasn't you, tell an administrator right away.`).catch(() => false);

/** The second step of signing in: the authenticator app's code (or a backup code), after the password or emailed code. */
export async function finishSecondStep(_prev: Result | null, form: FormData): Promise<Result> {
  const pending = await pendingSecondStep();
  if (!pending) return { error: "That took too long. Start over and sign in again." };
  if (!(await allowFromAddress("two-step", 30, 900, { failClosed: true }))) return { error: "Too many tries from here. Wait 15 minutes." };
  if (!(await allowHit(`two-step:${pending.personId}`, MAX_TRIES, 900, { failClosed: true })))
    return { error: "Too many wrong codes. Wait 15 minutes, then sign in again." };
  const db = await getDb();
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.id, pending.personId), eq(people.active, true), eq(people.approved, true), isNull(people.removedAt)));
  if (!person) return { error: "That took too long. Start over and sign in again." };
  const used = await spendSecondCode(person.id, String(form.get("code") ?? ""));
  if (!used) return { error: WRONG };
  await clearSecondStep();
  await startSession(person.id);
  const actor = { id: person.id, firstName: person.firstName, lastName: person.lastName };
  if (used === "backup") {
    const { backupLeft } = await twoStepStatus(person.id);
    await audit("twostep.backup", `Signed in with a backup code (${backupLeft} left).`, { personId: person.id }, actor);
    await notify(
      person.email,
      "A CallTime backup code was used",
      `Someone signed in to your CallTime account with one of your backup codes just now. You have ${backupLeft} left. ` +
        "If you've lost your phone, open Profile › Sign-In to set up 2-step sign-in on your new one.",
    );
  }
  const to = safeNext(form.get("next"));
  const then = person.notificationsSetAt ? to : `/welcome?next=${encodeURIComponent(to)}`;
  if (pending.how === "password") redirect(then);
  // The first step was an emailed code: as with signing in by code alone, a password can be set without the old one.
  await markCodeSignIn(person.id);
  const [saved] = await db.select({ personId: passwords.personId }).from(passwords).where(eq(passwords.personId, person.id));
  redirect(!saved || pending.how === "reset" ? `/set-password?next=${encodeURIComponent(then)}` : then);
}

/** Profile › Sign-In › Set Up: a new secret for the person's authenticator app, as a QR code and as text. */
export async function beginTwoStepSetup(): Promise<TwoStepSetup> {
  const me = await currentPerson();
  if (!me) return { error: "Sign in again." };
  if ((await twoStepStatus(me.id)).on) return { error: "2-step sign-in is already on." };
  const secret = newTotpSecret();
  const values = { secret: encryptSecret(secret), confirmedAt: null, lastStep: 0, backupCodes: [], createdAt: nowLocal() };
  const db = await getDb();
  await db
    .insert(twoStep)
    .values({ personId: me.id, ...values })
    .onConflictDoUpdate({ target: twoStep.personId, set: values });
  const uri = otpauthUri(secret, me.email ?? `${me.firstName} ${me.lastName}`);
  const qr = qrcode(0, "M");
  qr.addData(uri);
  qr.make();
  return { secret: groupSecret(secret), uri, qrSvg: qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) };
}

/** Saves a fresh set of backup codes (hashes only) and returns them, to be shown once. */
async function replaceBackupCodes(personId: number) {
  const codes = newBackupCodes();
  const db = await getDb();
  await db
    .update(twoStep)
    .set({ backupCodes: codes.map(hashBackupCode) })
    .where(eq(twoStep.personId, personId));
  return codes;
}

/** Set Up, step 2: the first code from the app proves it's set up right. Then 2-step is on, with backup codes. */
export async function confirmTwoStepSetup(_prev: BackupCodesResult | null, form: FormData): Promise<BackupCodesResult> {
  const me = await currentPerson();
  if (!me) return { error: "Sign in again." };
  if (!(await allowHit(`two-step-setup:${me.id}`, 10, 900, { failClosed: true }))) return { error: "Too many tries. Wait 15 minutes." };
  const used = await spendSecondCode(me.id, String(form.get("code") ?? ""), { pending: true });
  if (!used) return { error: "That code isn't right. Check that the app shows CallTime, then type the code it shows now." };
  const db = await getDb();
  await db.update(twoStep).set({ confirmedAt: nowLocal() }).where(eq(twoStep.personId, me.id));
  const backupCodes = await replaceBackupCodes(me.id);
  // Sign-ins made before (with only one step) end; this one carries on.
  await endAllSessions(me.id, { keepThisDevice: true });
  await audit("twostep.on", "Turned on 2-step sign-in.", { personId: me.id });
  await notify(
    me.email,
    "2-step sign-in is on",
    "2-step sign-in is now on for your CallTime account. Signing in will ask for the code from your authenticator app.",
  );
  revalidatePath("/profile");
  return { ok: "2-step sign-in is on.", backupCodes };
}

/** New backup codes (the old ones stop working). Needs a current code, so someone at an unlocked computer can't. */
export async function makeNewBackupCodes(_prev: BackupCodesResult | null, form: FormData): Promise<BackupCodesResult> {
  const me = await currentPerson();
  if (!me) return { error: "Sign in again." };
  if (!(await allowHit(`two-step:${me.id}`, MAX_TRIES, 900, { failClosed: true }))) return { error: "Too many wrong codes. Wait 15 minutes." };
  if (!(await spendSecondCode(me.id, String(form.get("code") ?? "")))) return { error: WRONG };
  const backupCodes = await replaceBackupCodes(me.id);
  await audit("twostep.backup-new", "Made new 2-step backup codes.", { personId: me.id });
  revalidatePath("/profile");
  return { ok: "New backup codes made. The old ones no longer work.", backupCodes };
}

/** Turns the signed-in person's 2-step sign-in off. Needs a current code too. */
export async function turnOffTwoStep(_prev: Result | null, form: FormData): Promise<Result> {
  const me = await currentPerson();
  if (!me) return { error: "Sign in again." };
  if (!(await allowHit(`two-step:${me.id}`, MAX_TRIES, 900, { failClosed: true }))) return { error: "Too many wrong codes. Wait 15 minutes." };
  if (!(await spendSecondCode(me.id, String(form.get("code") ?? "")))) return { error: WRONG };
  const db = await getDb();
  await db.delete(twoStep).where(eq(twoStep.personId, me.id));
  await audit("twostep.off", "Turned off 2-step sign-in.", { personId: me.id });
  await notify(me.email, "2-step sign-in is off", "2-step sign-in was turned off for your CallTime account.");
  revalidatePath("/profile");
  return { ok: "2-step sign-in is off." };
}

/**
 * Staff › person › Admin actions: an administrator turns someone's 2-step sign-in off, for a lost phone with no
 * backup codes. They sign in with their password or an emailed code again, and are signed out everywhere.
 */
export async function resetTwoStep(form: FormData) {
  const me = await requireRole("admin");
  const personId = z.coerce.number().int().positive().parse(form.get("id"));
  // Their own is turned off from Profile, which asks for a code.
  if (personId === me.id) return;
  await requirePeopleHere(personId);
  const db = await getDb();
  const [gone] = await db.delete(twoStep).where(eq(twoStep.personId, personId)).returning({ personId: twoStep.personId });
  if (gone) {
    await endAllSessions(personId);
    const [person] = await db.select({ email: people.email, firstName: people.firstName }).from(people).where(eq(people.id, personId));
    await audit("twostep.reset", "Turned off their 2-step sign-in (administrator).", { personId });
    await notify(
      person?.email ?? null,
      "Your 2-step sign-in was turned off",
      "An administrator turned off 2-step sign-in for your CallTime account. Sign in with your password or an emailed code, then set it up again in Profile › Sign-In.",
    );
  }
  revalidatePath(`/staff/${personId}`);
}
