import { getEvent, getEventGroup, isPublishedGame } from "@/lib/data";
import { buildCalendar } from "@/lib/ical";
import { viewer } from "@/lib/permissions";

/**
 * Add to Calendar on a game page (walkthrough, Dec 7): the signed-in person's own published shifts on this game,
 * as one .ics file their phone opens in its calendar. Nothing for games they aren't on, and drafts stay hidden.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await viewer();
  if (!me) return new Response("Sign in first", { status: 401 });
  const opened = await getEvent(Number((await params).id));
  if (!opened) return new Response("Not found", { status: 404 });
  const crews = (await getEventGroup(opened)).filter(isPublishedGame);
  const shifts = crews.flatMap((c) =>
    c.shifts
      .filter((s) => s.personId === me.id && s.publishedAt && s.status !== "declined")
      .map((s) => ({ id: s.id, title: c.title, positionName: s.positionName, startsAt: s.startsAt, endsAt: s.endsAt, venue: c.venue, notes: null })),
  );
  if (!shifts.length) return new Response("Not found", { status: 404 });
  const ics = buildCalendar(`CallTime · ${crews[0].title}`, shifts, { host: new URL(req.url).host });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="calltime-game-${opened.id}.ics"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
