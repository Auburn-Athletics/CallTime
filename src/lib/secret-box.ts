import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Secrets kept in app_settings (the Slack bot token, the web push private key) are encrypted
// (security review, 2026-11-18), so a database backup or the Export All Data sheet doesn't hand
// them out. AES-256-GCM, stored as "enc:v1:<iv>:<tag>:<ciphertext>" (each base64url).
//
// The key: SETTINGS_ENCRYPTION_KEY (32 random bytes, base64), else one worked out from
// SESSION_SECRET with HKDF (its own "info" string, so it's never the cookie-signing key itself).
// Changing whichever one is used makes the saved secrets unreadable: Slack then has to be
// connected again, and push sends stop until people turn notifications back on (a new push key
// is made). Values saved before encryption still read, and are encrypted the next time they're read
// or saved.

const PREFIX = "enc:v1:";
const HKDF_INFO = "calltime app_settings encryption v1";

let cached: Buffer | undefined;

function localSecret() {
  // Development without SESSION_SECRET: the same .data/session-secret file session cookies use.
  const dir = path.join(process.cwd(), ".data");
  const file = path.join(dir, "session-secret");
  mkdirSync(dir, { recursive: true });
  // Created only if it isn't there yet ("wx"), in one step, so two processes starting together can't both write one.
  try {
    writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  return readFileSync(file, "utf8").trim();
}

/** The 32-byte key secrets are encrypted with. */
export function settingsKey(): Buffer {
  if (cached) return cached;
  const given = process.env.SETTINGS_ENCRYPTION_KEY?.trim();
  if (given) {
    const key = Buffer.from(given, "base64");
    if (key.length !== 32) throw new Error("SETTINGS_ENCRYPTION_KEY must be 32 random bytes, base64 (openssl rand -base64 32).");
    return (cached = key);
  }
  const secret = process.env.SESSION_SECRET || (process.env.DATABASE_URL ? undefined : localSecret());
  if (!secret) throw new Error("Set SETTINGS_ENCRYPTION_KEY or SESSION_SECRET in the server's environment.");
  return (cached = Buffer.from(hkdfSync("sha256", secret, "calltime-settings", HKDF_INFO, 32)));
}

/** For tests: forget the key so a changed environment is read again. */
export function resetSettingsKey() {
  cached = undefined;
}

export const isEncrypted = (value: string | null | undefined) => !!value?.startsWith(PREFIX);

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", settingsKey(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${body.toString("base64url")}`;
}

/** The secret in a saved value; a value saved before encryption comes back as it is. Throws if it can't be decrypted. */
export function decryptSecret(value: string): string {
  if (!isEncrypted(value)) return value;
  const [iv, tag, body] = value.slice(PREFIX.length).split(":");
  const decipher = createDecipheriv("aes-256-gcm", settingsKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}
