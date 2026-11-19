import "server-only";
import { createHash, randomInt } from "node:crypto";
import { and, desc, eq, gt, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { loginCodes } from "@/db/schema";
import { emailConfigured, sendEmail } from "@/lib/email";
import { rules } from "@/lib/rules";
import { nowLocal, toDate, toLocal } from "@/lib/time";

/** Emailed 6-digit codes: signing in, the second step after a password, and confirming a new email. Only a hash is stored. */

export const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");
export const minutesFromNow = (m: number) => toLocal(new Date(toDate(nowLocal()).getTime() + m * 60_000));

/**
 * Whether a code may be shown on screen instead of emailed (SIGN_IN_TEST_CODES=1, for testing with no
 * email set up). Never on a production server, except the demo build the screen tests run (security
 * review, 2026-11-18): on a live site anyone could read the code for anyone else's email.
 */
export function testCodesAllowed() {
  if (process.env.SIGN_IN_TEST_CODES !== "1" || emailConfigured()) return false;
  return process.env.NODE_ENV !== "production" || process.env.DEMO_MODE === "1";
}

/**
 * Makes a code for this person and emails it: to their own email, or to `newEmail` when it confirms
 * a new address. Returns the code only when it may be shown on screen (testCodesAllowed).
 */
export async function issueCode(
  person: { id: number; email: string | null },
  newEmail: string | null = null,
): Promise<{ emailed: boolean; testCode?: string }> {
  const db = await getDb();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const minutes = rules().codeMinutes;
  await db.insert(loginCodes).values({ personId: person.id, codeHash: hashCode(code), expiresAt: minutesFromNow(minutes), createdAt: nowLocal(), newEmail });
  const emailed = newEmail
    ? await sendEmail(
        newEmail,
        `Confirm your new CallTime email: ${code}`,
        `Your code is ${code}. Enter it on your CallTime profile to start using this email. It works for ${minutes} minutes.\n\nIf you didn't ask for this, you can ignore this email: nothing changes.`,
      )
    : await sendEmail(
        person.email,
        `Your CallTime code: ${code}`,
        `Your sign-in code is ${code}. It works for ${minutes} minutes.\n\nIf you didn't ask for it, you can ignore this email.`,
      );
  if (!emailed && testCodesAllowed()) return { emailed, testCode: code };
  return { emailed };
}

/** The new email waiting for its code on this person's profile, if any. */
export async function pendingEmailChange(personId: number) {
  const db = await getDb();
  const [row] = await db
    .select({ newEmail: loginCodes.newEmail })
    .from(loginCodes)
    .where(and(eq(loginCodes.personId, personId), isNull(loginCodes.usedAt), isNotNull(loginCodes.newEmail), gt(loginCodes.expiresAt, nowLocal())))
    .orderBy(desc(loginCodes.id))
    .limit(1);
  return row?.newEmail ?? null;
}
