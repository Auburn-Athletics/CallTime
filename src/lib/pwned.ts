import "server-only";
import { createHash } from "node:crypto";

/**
 * How many times a password shows up in known data breaches, from Have I Been Pwned's Pwned Passwords
 * (security review, 2026-11-18). Only the first 5 characters of the password's SHA-1 leave the server
 * (k-anonymity), and the answer is padded so its size gives nothing away. When the service can't be
 * reached in 3 seconds the password is allowed (null): a breach check must never stop someone saving one.
 * PWNED_PASSWORDS=off turns the check off (a server with no internet access).
 */
export async function pwnedCount(password: string): Promise<number | null> {
  if (process.env.PWNED_PASSWORDS === "off") return null;
  const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "CallTime-password-check" },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    for (const line of (await res.text()).split("\n")) {
      const [rest, count] = line.trim().split(":");
      if (rest === suffix) return Number(count) || 0;
    }
    return 0;
  } catch (error) {
    console.warn("Pwned Passwords check skipped:", error instanceof Error ? error.message : error);
    return null;
  }
}
