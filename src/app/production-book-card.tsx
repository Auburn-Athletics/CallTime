import { ProductionBookUpload } from "@/app/events/[id]/production-book-upload";
import { listEvents } from "@/lib/data";
import { features } from "@/lib/features";
import { canManageGames, type Viewer } from "@/lib/permissions";
import { bookKeyOf, booksForGames } from "@/lib/production-books";
import { addDays, formatDay } from "@/lib/time";

const DAYS_AHEAD = 21;
const MAX_GAMES = 8;

/**
 * Upload Production Book on the Dashboard (Jake, 2026-12-09): administrators, and Full-Time Staff for the shows they
 * schedule, add a game's book without opening the game. Lists the next three weeks of games that don't have one yet.
 * Only with Production Books turned on; the upload itself checks the same permission as the game page.
 */
export async function ProductionBookCard({ viewer, day }: { viewer: Viewer; day: string }) {
  if (!features().productionBooks) return null;
  const upcoming = await listEvents(day, addDays(day, DAYS_AHEAD));
  // A game with two crews is one game: the first crew's id (events.groupId) names it.
  const games = new Map<number, typeof upcoming>();
  for (const e of upcoming) games.set(bookKeyOf(e), [...(games.get(bookKeyOf(e)) ?? []), e]);
  const mine = [...games.entries()].filter(
    ([, crews]) =>
      crews.every((c) => canManageGames(viewer, c.showTypeId)) &&
      // Sports games, at home: the book names the Away Team.
      crews.some((c) => (c.opponent || c.sport) && c.homeAway !== "away"),
  );
  if (!mine.length) return null;
  const books = await booksForGames(mine.map(([key]) => key));
  const missing = mine.filter(([key]) => !books.has(key));
  return (
    <section className="card mb-6 p-4" aria-labelledby="production-book-card">
      <h2 id="production-book-card" className="font-semibold">
        Upload Production Book
      </h2>
      {missing.length ? (
        <>
          <p className="mb-2 text-sm text-slate-500">
            Home games in the next {DAYS_AHEAD / 7} weeks with no production book yet. Crew get Show at a Glance once it&apos;s added.
          </p>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {missing.slice(0, MAX_GAMES).map(([key, crews]) => {
              const game = crews[0];
              return (
                <li key={key}>
                  <details className="group/book">
                    <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-x-3 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0 font-medium">
                        {game.title}
                        <span className="ml-2 font-normal text-slate-500">{formatDay(game.callTime)}</span>
                      </span>
                      <span className="text-brand">Add Book</span>
                    </summary>
                    <div className="px-3 pb-3">
                      <ProductionBookUpload eventId={key} saved={null} />
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
          {missing.length > MAX_GAMES && (
            <p className="mt-2 text-xs text-slate-500">And {missing.length - MAX_GAMES} more. Open a game to add its book.</p>
          )}
        </>
      ) : (
        <p className="text-sm text-slate-500">Every home game in the next {DAYS_AHEAD / 7} weeks has its production book.</p>
      )}
    </section>
  );
}
