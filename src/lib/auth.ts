import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { passkeyChallenges, passkeys, passwords, people } from "@/db/schema";
import { formatDay, nowLocal, toDate, toLocal } from "@/lib/time";
import {
  makeSessionToken,
  makeSignedToken,
  PRIVILEGED_MAX_DAYS,
  readSession,
  readSignedToken,
  secondsLeft,
  sessionTokenWithVersion,
  secureCookies,
  SESSION_COOKIE,
} from "@/lib/session-token";
import { rules } from "@/lib/rules";
import { twoStepStatus } from "@/lib/two-step";

/**
 * Passwords and Face ID (Jake, 2026-10-21): the emailed code signs someone in
 * the first time and whenever they forget their password; after that they use
 * their email and password, or Face ID / Touch ID / fingerprint (a passkey).
 */

export { MAX_PASSWORD, MIN_PASSWORD, passwordProblem } from "@/lib/auth-rules";

// Cookies are HTTPS-only on a production server (security review, 2026-11-18; src/lib/session-token.ts).
const secure = secureCookies;

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key))),
  );

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${(await derive(password, salt)).toString("base64url")}`;
}

// Checked against when there's no such account or no password, so a wrong email takes as long as a wrong password
// and the time taken doesn't tell anyone which emails are on staff (security review, 2026-11-18).
let dummyHash: Promise<string> | undefined;
export const timeWaster = () => (dummyHash ??= hashPassword(randomBytes(16).toString("hex")));

export async function checkPassword(password: string, stored: string) {
  const [kind, salt, key] = stored.split("$");
  if (kind !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const given = await derive(password, Buffer.from(salt, "base64url"));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** The approved, active staff member with this email (any capitals), if there is one; emails are unique (migration 0061). */
export async function activeStaffByEmail(email: string) {
  const db = await getDb();
  const [person] = await db
    .select()
    .from(people)
    .where(
      and(eq(people.approved, true), eq(people.active, true), isNull(people.removedAt), sql`lower(${people.email}) = ${email.trim().toLowerCase()}`),
    )
    .orderBy(people.id)
    .limit(1);
  return person;
}

/**
 * How many days a new sign-in for this person lasts: the Sign-in length setting (its own for administrators,
 * Jake, 2026-11-01), and never more than PRIVILEGED_MAX_DAYS for administrators and schedulers (2026-11-18).
 */
export function sessionDaysFor(role: string) {
  const days = role === "admin" ? rules().adminSessionDays : rules().sessionDays;
  return role === "employee" ? days : Math.min(days, PRIVILEGED_MAX_DAYS);
}

/** Signs this person in on this device. */
export async function startSession(personId: number) {
  const db = await getDb();
  const [who] = await db.select({ role: people.role, version: people.sessionVersion }).from(people).where(eq(people.id, personId));
  const days = sessionDaysFor(who?.role ?? "employee");
  (await cookies()).set(SESSION_COOKIE, makeSessionToken(personId, Date.now(), days, who?.version ?? 0), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: secure(),
    maxAge: days * 86_400,
  });
}

/**
 * Ends every sign-in this person has, on every device (their session version goes up). With keepThisDevice,
 * the sign-in on this browser carries on (same start and end) with the new version.
 */
export async function endAllSessions(personId: number, { keepThisDevice = false } = {}) {
  const db = await getDb();
  const [row] = await db
    .update(people)
    .set({ sessionVersion: sql`${people.sessionVersion} + 1` })
    .where(eq(people.id, personId))
    .returning({ version: people.sessionVersion });
  if (!keepThisDevice || !row) return;
  const jar = await cookies();
  const session = readSession(jar.get(SESSION_COOKIE)?.value);
  if (session?.personId !== personId) return;
  jar.set(SESSION_COOKIE, sessionTokenWithVersion(session, row.version), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: secure(),
    maxAge: secondsLeft(session),
  });
}

/** Where to go after signing in: the page they asked for, if it's one of ours. */
export const safeNext = (next: unknown) => {
  const to = String(next ?? "");
  // Browsers read "/\evil.com" as "//evil.com", so backslashes and control characters are refused too (2026-11-13).
  return to.startsWith("/") && !to.startsWith("//") && !/[\\\u0000-\u001f]/.test(to) ? to : "/";
};

// Right after an emailed-code sign-in, setting a password doesn't need the old one (that's "Forgot password").
const FRESH_COOKIE = "crew_fresh_code";
const FRESH_MINUTES = 30;

export async function markCodeSignIn(personId: number) {
  (await cookies()).set(FRESH_COOKIE, makeSignedToken(`fresh-${personId}`, FRESH_MINUTES), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: secure(),
    maxAge: FRESH_MINUTES * 60,
  });
}

export async function signedInByCode(personId: number) {
  return readSignedToken((await cookies()).get(FRESH_COOKIE)?.value) === `fresh-${personId}`;
}

export async function clearCodeSignIn() {
  (await cookies()).delete(FRESH_COOKIE);
}

// Passkeys (WebAuthn). The site's own address is the "relying party": a passkey made on
// crewscheduler-one.vercel.app only works there.
const CHALLENGE_COOKIE = "crew_passkey_challenge";
const CHALLENGE_MINUTES = 5;

let warnedNoAppUrl = false;

/**
 * The site's address for Face ID. From APP_URL when it's set (security review, 2026-11-18): the request's
 * own Host header is only trusted on a local or test server, or (with a warning) a live one missing APP_URL.
 */
export async function relyingParty() {
  const configured =
    process.env.APP_URL?.trim() || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  if (configured) {
    try {
      const url = new URL(configured);
      return { rpID: url.hostname, origin: url.origin };
    } catch {
      console.error("APP_URL isn't a web address; Face ID falls back to the request's address.");
    }
  }
  if (process.env.NODE_ENV === "production" && !warnedNoAppUrl) {
    warnedNoAppUrl = true;
    console.warn("APP_URL isn't set, so Face ID trusts the request's Host header. Set APP_URL to the site's address.");
  }
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "localhost").split(",")[0].trim();
  const proto = (h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https")).split(",")[0].trim();
  return { rpID: host.replace(/:\d+$/, ""), origin: `${proto}://${host}` };
}

const minutesFromNow = (m: number) => toLocal(new Date(toDate(nowLocal()).getTime() + m * 60_000));

/**
 * Remembers the challenge the browser has to sign (and for whom), for a few minutes. It's kept in the
 * database, so each one works once (security review, 2026-11-18); the cookie only names it.
 */
export async function rememberChallenge(challenge: string, personId?: number) {
  const db = await getDb();
  const id = randomBytes(16).toString("hex");
  await db.insert(passkeyChallenges).values({ id, challenge, personId: personId ?? null, expiresAt: minutesFromNow(CHALLENGE_MINUTES) });
  // Now and then, old challenges are cleared out.
  if (Math.random() < 0.05) await db.delete(passkeyChallenges).where(lt(passkeyChallenges.expiresAt, minutesFromNow(-60)));
  (await cookies()).set(CHALLENGE_COOKIE, makeSignedToken(id, CHALLENGE_MINUTES), {
    path: "/",
    httpOnly: true,
    sameSite: "strict",
    secure: secure(),
    maxAge: CHALLENGE_MINUTES * 60,
  });
}

/** The remembered challenge, used once: marked used in the same step that reads it, so two tries can't both get it. */
export async function takeChallenge(): Promise<{ challenge: string; personId: number } | null> {
  const jar = await cookies();
  const id = readSignedToken(jar.get(CHALLENGE_COOKIE)?.value);
  jar.delete(CHALLENGE_COOKIE);
  if (!id) return null;
  const db = await getDb();
  const [row] = await db
    .update(passkeyChallenges)
    .set({ usedAt: nowLocal() })
    .where(and(eq(passkeyChallenges.id, id), isNull(passkeyChallenges.usedAt), gt(passkeyChallenges.expiresAt, nowLocal())))
    .returning({ challenge: passkeyChallenges.challenge, personId: passkeyChallenges.personId });
  return row ? { challenge: row.challenge, personId: row.personId ?? 0 } : null;
}

/** A friendly name for the device a passkey was made on, from its browser. */
export async function deviceName() {
  const ua = (await headers()).get("user-agent") ?? "";
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android phone";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows computer";
  if (/CrOS/.test(ua)) return "Chromebook";
  return "This device";
}

/** Profile › Sign-In: whether they have a password, their Face ID devices, and their 2-step sign-in. */
export async function signInMethods(personId: number) {
  const db = await getDb();
  const [[saved], keys, twoStep] = await Promise.all([
    db.select({ setAt: passwords.setAt }).from(passwords).where(eq(passwords.personId, personId)),
    db.select().from(passkeys).where(eq(passkeys.personId, personId)).orderBy(passkeys.createdAt),
    twoStepStatus(personId),
  ]);
  return {
    hasPassword: !!saved,
    twoStep,
    keys: keys.map((k) => ({
      id: k.id,
      deviceName: k.deviceName,
      createdAt: formatDay(k.createdAt),
      lastUsed: k.lastUsedAt ? formatDay(k.lastUsedAt) : null,
    })),
  };
}

export type SignInMethod = "email" | "app" | "face_id";

/**
 * How an administrator or scheduler finishes signing in (Jake, 2026-11-30). What they chose only counts while it
 * still works, so nobody is locked out: Face ID needs a device saved, the app needs 2-Step Sign-In on.
 */
export async function effectiveSignInMethod(personId: number): Promise<SignInMethod> {
  const db = await getDb();
  const [[who], keys, step] = await Promise.all([
    db.select({ method: people.signInMethod }).from(people).where(eq(people.id, personId)),
    db.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.personId, personId)).limit(1),
    twoStepStatus(personId),
  ]);
  if (step.on) return "app";
  if (who?.method === "face_id" && keys.length > 0) return "face_id";
  return "email";
}
