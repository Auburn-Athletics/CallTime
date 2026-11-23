import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/**
 * 2-Step Sign-In with an authenticator app (Jake, 2026-11-20): the standard 6-digit codes that change every
 * 30 seconds (RFC 6238 TOTP, SHA-1), which Google Authenticator, Microsoft Authenticator, 1Password, Authy
 * and the iPhone's own Passwords app all make. Plain functions with no database, so they can be tested alone.
 */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const STEP_SECONDS = 30;
/** Codes from one step before or after now also work, for a phone clock that's a little off. */
const DRIFT_STEPS = 1;

export function base32Encode(bytes: Buffer) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string) {
  const clean = text.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error("Not base32");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new random secret (160 bits, as RFC 4226 recommends), in base32. */
export const newTotpSecret = () => base32Encode(randomBytes(20));

/** The 30-second step a time falls in. */
export const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP_SECONDS);

/** The 6-digit code for one step. */
export function totpCode(secret: string, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  const n = (mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(n).padStart(6, "0");
}

/**
 * The step a typed code belongs to, if it's right for now (give or take one step) and newer than `lastStep`,
 * the step of the last code that worked: a code can't be used twice, even by someone who saw it typed.
 */
export function matchTotp(secret: string, typed: string, lastStep: number, now = Date.now()): number | null {
  const code = typed.replace(/\D/g, "");
  if (code.length !== 6) return null;
  const current = stepAt(now);
  let found: number | null = null;
  // Every step in the window is checked (not stopping at the first match), so the time taken doesn't vary.
  for (let step = current - DRIFT_STEPS; step <= current + DRIFT_STEPS; step++) {
    const same = timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code));
    if (same && step > lastStep && found === null) found = step;
  }
  return found;
}

/** The link an authenticator app reads from the QR code (or opens directly on a phone). */
export function otpauthUri(secret: string, account: string, issuer = "CallTime") {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`;
}

/** The secret in groups of four, easier to type into an app by hand. */
export const groupSecret = (secret: string) => secret.replace(/(.{4})/g, "$1 ").trim();

// Backup codes: for a lost or replaced phone. Ten, each working once, shown only when they're made.
// Letters and digits that can't be mixed up (no 0/O, 1/I/L), as two groups of five.
const BACKUP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const BACKUP_CODE_COUNT = 10;

export function newBackupCodes(count = BACKUP_CODE_COUNT) {
  return Array.from({ length: count }, () => {
    let s = "";
    for (let i = 0; i < 10; i++) s += BACKUP_ALPHABET[randomInt(BACKUP_ALPHABET.length)];
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  });
}

/** A backup code as typed (any capitals, spaces or dashes) in its stored form: only a hash is kept. */
export function hashBackupCode(typed: string) {
  const clean = typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return createHash("sha256").update(`calltime-backup:${clean}`).digest("hex");
}

/** Whether what was typed looks like a backup code (10 letters and digits) rather than an app code. */
export const looksLikeBackupCode = (typed: string) => typed.replace(/[^A-Za-z0-9]/g, "").length === 10;
