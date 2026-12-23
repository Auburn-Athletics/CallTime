// Require 2-Step for Administrators (starting prompt, Dec 23 2026). Off until an administrator turns it on and picks a
// start date. Before that date administrators see a reminder; from that date an administrator who still signs in with
// only an emailed code works as an Employee (Dashboard, My schedule, Profile) until they turn on 2-Step Sign-In or
// Face ID in Profile › Sign-In. Nobody is locked out: Profile always opens, and the fix takes a minute.

export type AdminTwoStepRule = { on: boolean; startsOn: string | null };
export type AdminTwoStepState = "ok" | "due" | "blocked";

/** Where an administrator stands: ok (rule off, or already protected), due (before the start date), blocked (on or after it). */
export function adminTwoStepState(rule: AdminTwoStepRule, today: string, protectedSignIn: boolean): AdminTwoStepState {
  if (!rule.on || protectedSignIn) return "ok";
  if (rule.startsOn && today < rule.startsOn) return "due";
  return "blocked";
}

/** Reads the saved rule; anything unreadable counts as off. */
export function parseAdminTwoStep(raw: string | null | undefined): AdminTwoStepRule {
  try {
    const v = JSON.parse(raw ?? "") as { on?: unknown; startsOn?: unknown };
    const startsOn = typeof v.startsOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.startsOn) ? v.startsOn : null;
    return { on: v.on === true && startsOn != null, startsOn };
  } catch {
    return { on: false, startsOn: null };
  }
}
