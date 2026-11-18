import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Signed session cookies: "personId.expiresMs.signature". The secret comes
// from SESSION_SECRET, or a random one kept in .data/session-secret.

export const SESSION_COOKIE = "crew_session";
export const SESSION_DAYS = 30;
/** The My schedule link last opened on this browser (its token), so the photos on it load. */
export const LINK_COOKIE = "crew_link";

let secret: string | undefined;
function getSecret() {
  if (secret) return secret;
  if (process.env.SESSION_SECRET) return (secret = process.env.SESSION_SECRET);
  // Hosted servers can't keep a file between restarts, so the secret has to be set.
  if (process.env.DATABASE_URL) throw new Error("Set SESSION_SECRET (a long random string) in the server's environment.");
  const dir = path.join(process.cwd(), ".data");
  const file = path.join(dir, "session-secret");
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });
  }
  return (secret = readFileSync(file, "utf8").trim());
}

const sign = (payload: string) => createHmac("sha256", getSecret()).update(payload).digest("base64url");

export function makeSessionToken(personId: number, now = Date.now(), days = SESSION_DAYS) {
  const payload = `${personId}.${now + days * 86_400_000}`;
  return `${payload}.${sign(payload)}`;
}

/** The person id in a valid, unexpired session token, else null. */
export function readSessionToken(token: string | undefined, now = Date.now()): number | null {
  const parts = token?.split(".");
  if (!parts || parts.length !== 3) return null;
  const [id, expires, sig] = parts;
  const expected = Buffer.from(sign(`${id}.${expires}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!(Number(expires) > now)) return null;
  const personId = Number(id);
  return Number.isInteger(personId) && personId > 0 ? personId : null;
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
