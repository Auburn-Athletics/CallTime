import { getEvents, personByScheduleToken, upcomingShiftsFor } from "@/lib/data";
import { currentPerson } from "@/lib/session";
import { addDays, formatDay, formatTime, nowLocal, today } from "@/lib/time";

/** How far ahead the saved call sheet reaches. */
const DAYS = 14;

/**
 * The offline call sheet (Jake, 2026-10-21): the signed-in person's (or a My schedule link's)
 * published shifts for the next two weeks, with call times, venues, notes and who else is on the
 * crew. The app saves it on the phone so it still opens when stadium Wi-Fi and cell service don't.
 */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  const person = token ? await personByScheduleToken(token) : await currentPerson();
  if (!person?.active) return new Response("Sign in first.", { status: 401 });
  const day = today();
  const until = `${addDays(day, DAYS)} 00:00:00`;
  const mine = (await upcomingShiftsFor(person.id, day, { publishedOnly: true })).filter(
    (s) => s.startsAt < until && s.status !== "declined" && !s.releasedAt,
  );
  const games = new Map((await getEvents([...new Set(mine.map((s) => s.eventId))], { anyDepartment: true })).map((e) => [e.id, e]));
  const shifts = mine.map((s) => {
    const game = games.get(s.eventId);
    return {
      day: formatDay(s.startsAt),
      title: s.title,
      position: s.positionName,
      call: formatTime(s.startsAt),
      end: formatTime(s.endsAt),
      onAir: game && game.startsAt !== game.callTime ? formatTime(game.startsAt) : null,
      venue: s.venue,
      outlet: game?.outlet ?? null,
      notes: s.notes,
      crew: (game?.shifts ?? [])
        .filter((c) => c.personName && c.publishedAt && c.status !== "declined")
        .map((c) => ({ name: c.personName!, position: c.positionName, call: formatTime(c.startsAt), me: c.personId === person.id })),
    };
  });
  return Response.json(
    {
      name: `${person.firstName} ${person.lastName}`,
      savedAt: nowLocal(),
      savedLabel: `${formatDay(nowLocal())} at ${formatTime(nowLocal())}`,
      shifts,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
