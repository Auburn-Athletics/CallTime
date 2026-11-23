import { personByScheduleToken } from "@/lib/data";
import { calendarFeed, calendarResponse } from "@/lib/calendar-feed";

/**
 * The older calendar feed, built on the My schedule link, kept so calendars already subscribed to it keep
 * working until that link is reset or turns a year old. New subscriptions use the separate calendar link
 * (/calendar/<token>.ics, src/lib/calendar-feed.ts), which doesn't expire. Reading it doesn't mark shifts seen.
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const person = await personByScheduleToken(token);
  if (!person?.active) return new Response("Not found", { status: 404 });
  return calendarResponse(req, await calendarFeed(person, new URL(req.url).host));
}
