// Synced calendar feed (Jake, 2026-11-20).
//
// Each person has their own private calendar link, /calendar/<token>.ics, that Apple, Google and Outlook
// Calendar subscribe to and fetch again on their own, so new, moved and removed shifts show up without
// anyone downloading a file. It's separate from the My schedule link (src/lib/schedule-link.ts): it doesn't
// expire after a year, because a calendar app would quietly keep showing old shifts, and resetting one link
// doesn't break the other. The person can reset it themselves on Profile; administrators on their Staff page.
//
// Tokens are 128 random bits, looked up by their SHA-256. The token is also kept encrypted (secret-box) so the
// link can be shown again; if the key changes and it can't be read, the person just gets a new link.
// Turning someone off or removing them clears it (the people_calendar_feed trigger, drizzle/0067).
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { people } from "@/db/schema";
import { upcomingShiftsFor } from "@/lib/data";
import { buildCalendar } from "@/lib/ical";
import { decryptSecret, encryptSecret } from "@/lib/secret-box";
import { addDays, today } from "@/lib/time";

const TOKEN = /^[0-9a-f]{32}$/;
/** How far back the feed goes, so last week's games stay on the calendar. */
const FEED_DAYS_BACK = 30;

export const hashCalendarToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/** The path of someone's calendar feed. */
export const calendarFeedPath = (token: string) => `/calendar/${token}.ics`;

/** Gives the person a new calendar link (the old one stops working right away) and returns its token. */
export async function newCalendarToken(personId: number) {
  const token = randomBytes(16).toString("hex");
  const db = await getDb();
  await db
    .update(people)
    .set({ calendarToken: encryptSecret(token), calendarTokenHash: hashCalendarToken(token) })
    .where(and(eq(people.id, personId), eq(people.active, true), isNull(people.removedAt)));
  return token;
}

/** The token of someone's calendar link, made the first time it's needed. Null for people turned off or removed. */
export async function calendarToken(person: { id: number; active: boolean; removedAt: string | null; calendarToken: string | null }) {
  if (!person.active || person.removedAt) return null;
  if (person.calendarToken) {
    try {
      const token = decryptSecret(person.calendarToken);
      if (TOKEN.test(token)) return token;
    } catch {
      // The encryption key changed: fall through and make a new link.
    }
  }
  return newCalendarToken(person.id);
}

/** Who a calendar link belongs to: approved, active and not removed. */
export async function personByCalendarToken(token: string) {
  if (!TOKEN.test(token)) return null;
  const db = await getDb();
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.calendarTokenHash, hashCalendarToken(token)), eq(people.approved, true), eq(people.active, true), isNull(people.removedAt)));
  return person ?? null;
}

/** The person's calendar feed: their published shifts from a month ago on, minus any they turned down. */
export async function calendarFeed(person: { id: number; firstName: string; lastName: string }, host: string) {
  const shifts = await upcomingShiftsFor(person.id, addDays(today(), -FEED_DAYS_BACK), { publishedOnly: true });
  return buildCalendar(
    `CallTime · ${person.firstName} ${person.lastName}`,
    shifts.filter((s) => s.status !== "declined").map((s) => ({ ...s, released: !!s.releasedAt })),
    { host },
  );
}

/**
 * The feed as a response. Calendar apps ask often, so it carries an ETag of its shifts and answers
 * 304 Not Modified when nothing changed. DTSTAMP changes on every build, so it's left out of the tag.
 */
export function calendarResponse(req: Request, ics: string) {
  const etag = `"${createHash("sha256")
    .update(ics.replace(/^DTSTAMP:.*$/gm, ""))
    .digest("base64url")
    .slice(0, 27)}"`;
  const headers = {
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": 'inline; filename="calltime-shifts.ics"',
    "Cache-Control": "private, max-age=300",
    ETag: etag,
    "X-Robots-Tag": "noindex",
    "Referrer-Policy": "no-referrer",
  };
  const asked = req.headers.get("if-none-match");
  if (asked && asked.split(",").some((t) => t.trim().replace(/^W\//, "") === etag)) return new Response(null, { status: 304, headers });
  return new Response(ics, { headers });
}
