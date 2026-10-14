import { personByScheduleToken, upcomingShiftsFor } from "@/lib/data";
import { buildCalendar } from "@/lib/ical";
import { addDays, today } from "@/lib/time";

/**
 * A crew member's published shifts as a calendar feed, from their private My
 * schedule link: subscribe once in Apple, Google or Outlook Calendar and new
 * or changed shifts show up on their own. Reading it doesn't mark shifts seen.
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const person = await personByScheduleToken(token);
  if (!person?.active) return new Response("Not found", { status: 404 });
  const shifts = await upcomingShiftsFor(person.id, addDays(today(), -30), { publishedOnly: true });
  const ics = buildCalendar(
    `Crew schedule · ${person.firstName} ${person.lastName}`,
    shifts.map((s) => ({ ...s, released: !!s.releasedAt })),
    { host: new URL(req.url).host },
  );
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="crew-schedule.ics"',
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
}
