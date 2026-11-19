// The private "My schedule" link (security review, 2026-11-18).
//
// The link (/my/<token>) is view-only: anyone holding it sees the schedule, the calendar feed and the
// offline call sheet, but clocking in or out, breaks, Running Late, leave, availability, picking up,
// releasing or swapping shifts and voting all need the person to be signed in. Links used to be
// forwarded, left in shared inboxes and screenshotted, and with them anyone could clock someone in.
//
// Tokens are looked up by their SHA-256 (people.schedule_token_hash), stop working after a year
// (SCHEDULE_LINK_DAYS), and are replaced when someone is turned off or removed (a trigger, drizzle/0062).
// The plaintext token is still stored, because notification emails, push messages and the Staff and
// Profile pages build the link from it. Dropping it would mean minting a token at send time and only
// keeping hashes (so each email carries its own link); that's a later step.
import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { people } from "@/db/schema";
import { personByScheduleToken, SCHEDULE_LINK_DAYS } from "@/lib/data";
import { currentPerson } from "@/lib/session";

/** Says what a signed-out My schedule visitor has to do first, e.g. signInFirst("clock in"). */
export const signInFirst = (what: string) => `Sign in to ${what}. Your My schedule link only shows your schedule.`;

/**
 * Who a change is for: always whoever is signed in. When the change comes from a My schedule page (the
 * form sends its token), the link must be theirs too, so being signed in as someone else doesn't act on it.
 */
export async function actingPerson(token?: string | null) {
  const me = await currentPerson();
  if (!me) return null;
  if (token) {
    const owner = await personByScheduleToken(token);
    if (owner?.id !== me.id) return null;
  }
  return me;
}

/** Who a read-only view is for: the My schedule link's owner, or whoever is signed in. */
export async function viewingPerson(token?: string | null) {
  return token ? personByScheduleToken(token) : currentPerson();
}

/** Gives every link older than a year a new token (the nightly job); returns how many. */
export async function rotateExpiredScheduleLinks() {
  const db = await getDb();
  const rows = await db
    .update(people)
    // The trigger updates the hash and the date along with the token.
    .set({ scheduleToken: sql`replace(gen_random_uuid()::text, '-', '')` })
    .where(sql`${people.scheduleTokenCreatedAt} <= localtimestamp - make_interval(days => ${SCHEDULE_LINK_DAYS})`)
    .returning({ id: people.id });
  return rows.length;
}
