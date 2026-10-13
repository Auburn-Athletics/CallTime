import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Signed session cookies: "personId.expiresMs.signature". The secret comes
// from SESSION_SECRET, or a random one kept in .data/session-secret.

export const SESSION_COOKIE = "crew_session";
export const SESSION_DAYS = 30;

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

export function makeSessionToken(personId: number, now = Date.now()) {
  const payload = `${personId}.${now + SESSION_DAYS * 86_400_000}`;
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
