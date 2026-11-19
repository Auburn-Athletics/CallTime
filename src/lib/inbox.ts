// Where the app's own emails go (error alerts, feedback, the weekly What Changed email, demo
// requests): the first of these environment variables that's set, else ADMIN_EMAIL. There's no
// built-in address any more (security review, 2026-11-18: it used to be one person's own inbox).
// Set them to a department role mailbox; see README.

/** The first address set among `vars`, then ADMIN_EMAIL; null (with a warning) when none is set. */
export function inbox(...vars: string[]): string | null {
  for (const name of [...vars, "ADMIN_EMAIL"]) {
    const v = process.env[name]?.trim();
    if (v) return v;
  }
  console.warn(`No address to send to: set ${vars.join(" or ")} (or ADMIN_EMAIL). The email was skipped.`);
  return null;
}
