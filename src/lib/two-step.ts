import "server-only";
import { and, eq, isNotNull, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { twoStep } from "@/db/schema";
import { decryptSecret } from "@/lib/secret-box";
import { makeSignedToken, readSignedToken, secureCookies } from "@/lib/session-token";
import { hashBackupCode, looksLikeBackupCode, matchTotp } from "@/lib/totp";

/**
 * 2-Step Sign-In (Jake, 2026-11-20). Anyone can turn it on in Profile › Sign-In. Once it's on, a right
 * password or emailed code doesn't sign them in by itself: they also type the 6-digit code from their
 * authenticator app, or one of their backup codes. That way someone who learns a password, or gets into
 * the email account, still can't get in. Face ID and Microsoft sign-in already check two things (the
 * device plus the face or fingerprint; Microsoft's own 2-step), so they skip it.
 *
 * Between the two steps, a short signed cookie remembers who passed the first one and how.
 */

/** Whether this person's 2-step sign-in is on, and how many backup codes they have left. */
export async function twoStepStatus(personId: number) {
  const db = await getDb();
  const [row] = await db
    .select({ backupCodes: twoStep.backupCodes })
    .from(twoStep)
    .where(and(eq(twoStep.personId, personId), isNotNull(twoStep.confirmedAt)));
  return row ? { on: true, backupLeft: row.backupCodes.length } : { on: false, backupLeft: 0 };
}

export const hasTwoStep = async (personId: number) => (await twoStepStatus(personId)).on;

/**
 * Checks a code typed at the second step: the app's current code, or an unused backup code (used up here).
 * Each is spent in the same step that checks it, so two tries sent at once can't both use one.
 * `pending` checks the code of a setup not yet finished.
 */
export async function spendSecondCode(personId: number, typed: string, { pending = false } = {}): Promise<"app" | "backup" | null> {
  const db = await getDb();
  const [row] = await db.select().from(twoStep).where(eq(twoStep.personId, personId));
  if (!row || (pending ? row.confirmedAt : !row.confirmedAt)) return null;
  if (!pending && looksLikeBackupCode(typed)) {
    const hash = hashBackupCode(typed);
    const [spent] = await db
      .update(twoStep)
      .set({ backupCodes: sql`array_remove(${twoStep.backupCodes}, ${hash})` })
      .where(and(eq(twoStep.personId, personId), sql`${hash} = any(${twoStep.backupCodes})`))
      .returning({ personId: twoStep.personId });
    return spent ? "backup" : null;
  }
  let secret: string;
  try {
    secret = decryptSecret(row.secret);
  } catch {
    console.error(`2-step secret for person ${personId} can't be decrypted (was SETTINGS_ENCRYPTION_KEY or SESSION_SECRET changed?).`);
    return null;
  }
  const step = matchTotp(secret, typed, row.lastStep);
  if (step === null) return null;
  const [moved] = await db
    .update(twoStep)
    .set({ lastStep: step })
    .where(and(eq(twoStep.personId, personId), lt(twoStep.lastStep, step)))
    .returning({ personId: twoStep.personId });
  return moved ? "app" : null;
}

// The first step passed, waiting for the second.
const PENDING_COOKIE = "crew_two_step";
export const PENDING_MINUTES = 10;
/** How the first step was passed: a password, or an emailed code (which may also be a forgotten-password reset). */
export type FirstStep = "password" | "code" | "reset";

export async function startSecondStep(personId: number, how: FirstStep) {
  (await cookies()).set(PENDING_COOKIE, makeSignedToken(`2step-${personId}-${how}`, PENDING_MINUTES), {
    path: "/",
    httpOnly: true,
    sameSite: "strict",
    secure: secureCookies(),
    maxAge: PENDING_MINUTES * 60,
  });
}

/** Who passed the first step on this browser in the last few minutes, and how. */
export async function pendingSecondStep(): Promise<{ personId: number; how: FirstStep } | null> {
  const value = readSignedToken((await cookies()).get(PENDING_COOKIE)?.value);
  const m = /^2step-(\d+)-(password|code|reset)$/.exec(value ?? "");
  return m ? { personId: Number(m[1]), how: m[2] as FirstStep } : null;
}

export async function clearSecondStep() {
  (await cookies()).delete(PENDING_COOKIE);
}
