import { calendarFeed, calendarResponse, personByCalendarToken } from "@/lib/calendar-feed";

/**
 * Someone's synced calendar feed (Jake, 2026-11-20), /calendar/<token>.ics: subscribe once in Apple, Google or
 * Outlook Calendar and published shifts stay up to date on their own. Reading it doesn't mark shifts seen.
 */
export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const person = await personByCalendarToken(file.replace(/\.ics$/, ""));
  if (!person || !file.endsWith(".ics")) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  return calendarResponse(req, await calendarFeed(person, new URL(req.url).host));
}
