import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { passkeys, passwords, people } from "@/db/schema";
import { formatDay } from "@/lib/time";
import { makeSessionToken, makeSignedToken, readSignedToken, SESSION_COOKIE } from "@/lib/session-token";
import { rules } from "@/lib/rules";

/**
 * Passwords and Face ID (Jake, 2026-10-21): the emailed code signs someone in
 * the first time and whenever they forget their password; after that they use
 * their email and password, or Face ID / Touch ID / fingerprint (a passkey).
 */

export { MAX_PASSWORD, MIN_PASSWORD, passwordProblem } from "@/lib/auth-rules";

const secure = () => process.env.NODE_ENV === "production" && !!process.env.APP_URL?.startsWith("https");

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key))),
  );

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${(await derive(password, salt)).toString("base64url")}`;
}

export async function checkPassword(password: string, stored: string) {
  const [kind, salt, key] = stored.split("$");
  if (kind !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const given = await derive(password, Buffer.from(salt, "base64url"));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** The approved, active staff member with this email (any capitals), if there is one. */
export async function activeStaffByEmail(email: string) {
  const db = await getDb();
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.approved, true), eq(people.active, true), sql`lower(${people.email}) = ${email.trim().toLowerCase()}`))
    .orderBy(people.id)
    .limit(1);
  return person;
}

/** Signs this person in on this device. */
export async function startSession(personId: number) {
  // How long a sign-in lasts is set in Admin settings › Sign-In, with its own length for administrators (Jake, 2026-11-01).
  const db = await getDb();
  const [who] = await db.select({ role: people.role }).from(people).where(eq(people.id, personId));
  const days = who?.role === "admin" ? rules().adminSessionDays : rules().sessionDays;
  (await cookies()).set(SESSION_COOKIE, makeSessionToken(personId, Date.now(), days), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: secure(),
    maxAge: days * 86_400,
  });
}

/** Where to go after signing in: the page they asked for, if it's one of ours. */
/**
 * Where to go after signing in, only ever a path on this site. Browsers treat "/\" like "//" (a different
 * site), and control characters can be stripped to the same thing, so those are refused too.
 */
export const safeNext = (next: unknown) => {
  const to = String(next ?? "");
  if (!to.startsWith("/") || to.startsWith("//") || to.includes("\\") || /[\u0000-\u001f\u007f]/.test(to)) return "/";
  return to;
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

export async function relyingParty() {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "localhost").split(",")[0].trim();
  const proto = (h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https")).split(",")[0].trim();
  return { rpID: host.replace(/:\d+$/, ""), origin: `${proto}://${host}` };
}

/** Remembers the challenge the browser has to sign (and for whom), for a few minutes. */
export async function rememberChallenge(challenge: string, personId?: number) {
  (await cookies()).set(CHALLENGE_COOKIE, makeSignedToken(`${challenge}~${personId ?? 0}`, 5), {
    path: "/",
    httpOnly: true,
    sameSite: "strict",
    secure: secure(),
    maxAge: 300,
  });
}

/** The remembered challenge, used once. */
export async function takeChallenge(): Promise<{ challenge: string; personId: number } | null> {
  const jar = await cookies();
  const value = readSignedToken(jar.get(CHALLENGE_COOKIE)?.value);
  jar.delete(CHALLENGE_COOKIE);
  if (!value) return null;
  const [challenge, personId] = value.split("~");
  return challenge ? { challenge, personId: Number(personId) } : null;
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

/** Profile › Sign-In: whether they have a password, and their Face ID devices. */
export async function signInMethods(personId: number) {
  const db = await getDb();
  const [[saved], keys] = await Promise.all([
    db.select({ setAt: passwords.setAt }).from(passwords).where(eq(passwords.personId, personId)),
    db.select().from(passkeys).where(eq(passkeys.personId, personId)).orderBy(passkeys.createdAt),
  ]);
  return {
    hasPassword: !!saved,
    keys: keys.map((k) => ({
      id: k.id,
      deviceName: k.deviceName,
      createdAt: formatDay(k.createdAt),
      lastUsed: k.lastUsedAt ? formatDay(k.lastUsedAt) : null,
    })),
  };
}
