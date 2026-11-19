// Password rules, shared by the sign-in forms (browser) and the server.

// At least 12 characters for every new password (security review, 2026-11-18); passwords made before still work.
export const MIN_PASSWORD = 12;
export const MAX_PASSWORD = 200;

/** What makes a new password acceptable, as a sentence to show; null when it's fine. */
export function passwordProblem(password: string, confirm: string, email?: string | null, min = MIN_PASSWORD) {
  // The shortest password is set in Admin settings › Sign-In (Jake, 2026-11-01).
  min = Math.max(min, MIN_PASSWORD);
  if (password.length < min) return `Use at least ${min} characters.`;
  if (password.length > MAX_PASSWORD) return `Use at most ${MAX_PASSWORD} characters.`;
  if (password !== confirm) return "The two passwords don't match.";
  if (email && password.toLowerCase() === email.toLowerCase()) return "Pick something other than your email.";
  if (/^(.)\1+$/.test(password) || /^(password|12345678|123456789|qwertyui)/i.test(password)) return "That one is too easy to guess. Try another.";
  return null;
}

/** One email, one person (security review, 2026-11-18): what to say when someone else already uses it. */
export const EMAIL_TAKEN = "Another person on staff already uses that email. Each person needs their own email to sign in.";
