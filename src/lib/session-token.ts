import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Signed session cookies: "personId.version.startedMs.seenMs.expiresMs.signature". The secret comes
// from SESSION_SECRET, or a random one kept in .data/session-secret.
//
// Security review (2026-11-18):
// - version is the person's people.session_version; raising it (Sign Out Everywhere, a new password,
//   removing a Face ID device, disabling or deleting them) ends every sign-in made before.
// - seenMs is when the sign-in was last used, refreshed at most once a day (src/middleware.ts). A
//   sign-in not used for IDLE_DAYS stops working.
// - Administrators and schedulers sign in again after PRIVILEGED_MAX_DAYS, however long the
//   Sign-in length setting is (src/lib/session.ts checks it, since their role can change).

export const SESSION_COOKIE = "crew_session";
export const SESSION_DAYS = 30;
/** A sign-in not used for this many days stops working. */
export const IDLE_DAYS = 14;
/** Administrators' and schedulers' sign-ins last at most this many days. */
export const PRIVILEGED_MAX_DAYS = 7;
/** How often a sign-in's last-used time is moved up (a new cookie). */
export const REFRESH_MS = 86_400_000;
/** The My schedule link last opened on this browser (its token), so the photos on it load. */
export const LINK_COOKIE = "crew_link";

const DAY_MS = 86_400_000;

/**
 * Whether cookies are sent over HTTPS only: always on a production server, unless APP_URL says
 * it runs at http://localhost (browsers count localhost as secure anyway).
 */
export const secureCookies = () =>
  process.env.NODE_ENV === "production" && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(process.env.APP_URL ?? "");

let secret: string | undefined;
function getSecret() {
  if (secret) return secret;
  if (process.env.SESSION_SECRET) return (secret = process.env.SESSION_SECRET);
  // Hosted servers can't keep a file between restarts, so the secret has to be set.
  if (process.env.DATABASE_URL) throw new Error("Set SESSION_SECRET (a long random string) in the server's environment.");
  const dir = path.join(process.cwd(), ".data");
  const file = path.join(dir, "session-secret");
  mkdirSync(dir, { recursive: true });
  // Created only if it isn't there yet ("wx"), in one step, so two processes starting together can't both write one.
  try {
    writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  return (secret = readFileSync(file, "utf8").trim());
}

const sign = (payload: string) => createHmac("sha256", getSecret()).update(payload).digest("base64url");

export type Session = { personId: number; version: number; startedAt: number; seenAt: number; expiresAt: number };

function encode(s: Session) {
  const payload = `${s.personId}.${s.version}.${s.startedAt}.${s.seenAt}.${s.expiresAt}`;
  return `${payload}.${sign(payload)}`;
}

/** A new sign-in for this person that lasts `days`, carrying their session version. */
export function makeSessionToken(personId: number, now = Date.now(), days = SESSION_DAYS, version = 0) {
  return encode({ personId, version, startedAt: now, seenAt: now, expiresAt: now + days * DAY_MS });
}

/** The same sign-in (same start and end), carrying a new session version. */
export const sessionTokenWithVersion = (s: Session, version: number, now = Date.now()) => encode({ ...s, version, seenAt: now });

/** The same sign-in, marked as used now. */
export const refreshSessionToken = (s: Session, now = Date.now()) => encode({ ...s, seenAt: now });

/** Whether a sign-in's last-used time is old enough to move up. */
export const needsRefresh = (s: Session, now = Date.now()) => now - s.seenAt >= REFRESH_MS;

/** Seconds until a sign-in ends, for the cookie's max-age. */
export const secondsLeft = (s: Session, now = Date.now()) => Math.max(0, Math.floor((s.expiresAt - now) / 1000));

/** A valid, unexpired session that has been used in the last IDLE_DAYS, else null. */
export function readSession(token: string | undefined, now = Date.now()): Session | null {
  const parts = token?.split(".");
  if (!parts || parts.length !== 6) return null;
  const sig = parts.pop()!;
  const expected = Buffer.from(sign(parts.join(".")));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const [personId, version, startedAt, seenAt, expiresAt] = parts.map(Number);
  if (!Number.isInteger(personId) || personId <= 0 || !Number.isInteger(version)) return null;
  if (!(expiresAt > now) || !(now - seenAt < IDLE_DAYS * DAY_MS) || !(startedAt <= seenAt)) return null;
  return { personId, version, startedAt, seenAt, expiresAt };
}

/** The person id in a valid, unexpired session token, else null (signature and times only: see currentPerson). */
export function readSessionToken(token: string | undefined, now = Date.now()): number | null {
  return readSession(token, now)?.personId ?? null;
}

/**
 * A short-lived signed value for other cookies ("value.expiresMs.signature"; the value can't contain dots).
 * Signed with a "t:" prefix so one of these can never pass as a session token.
 */
export function makeSignedToken(value: string, minutes: number, now = Date.now()) {
  const payload = `${value}.${now + minutes * 60_000}`;
  return `${payload}.${sign(`t:${payload}`)}`;
}

/** The value in a valid, unexpired makeSignedToken token, else null. */
export function readSignedToken(token: string | undefined, now = Date.now()): string | null {
  const parts = token?.split(".");
  if (!parts || parts.length !== 3) return null;
  const [value, expires, sig] = parts;
  const expected = Buffer.from(sign(`t:${value}.${expires}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return Number(expires) > now ? value : null;
}

/** A short signature for a value that never expires (the Work History check link, 2026-11-17). */
export const shortSignature = (value: string) => sign(value).slice(0, 16);
