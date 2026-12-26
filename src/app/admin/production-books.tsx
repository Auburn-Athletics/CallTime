import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { events, positions, productionBooks } from "@/db/schema";
import { inDepartment } from "@/lib/department";
import { features } from "@/lib/features";
import { KIND_LABEL, type PositionKind } from "@/lib/production-book";
import { positionKinds } from "@/lib/production-books";
import { formatShortDay } from "@/lib/time";
import { savePositionKinds } from "./production-book-actions";
import { FeatureHeader } from "./toggle";

const ORDER: PositionKind[] = ["camera", "replay", "td", "engineer", "none"];

/**
 * Admin settings › Production Books (Jake, 2026-12-09): off until an administrator turns it on, so other schools and the
 * demo never see it. Books are uploaded on each game; here an administrator says what kind of work each position is.
 */
export async function ProductionBooksSection() {
  const on = features().productionBooks;
  const db = await getDb();
  const [list, recent] = on
    ? await Promise.all([
        db
          .select({ id: positions.id, name: positions.name })
          .from(positions)
          .where(and(await inDepartment(positions.departmentId)))
          .orderBy(asc(positions.sortOrder), asc(positions.name)),
        db
          .select({ id: productionBooks.id, eventId: events.id, title: events.title, away: productionBooks.awayTeam, startsAt: events.startsAt })
          .from(productionBooks)
          .innerJoin(events, eq(events.id, productionBooks.eventId))
          .where(await inDepartment(productionBooks.departmentId))
          .orderBy(desc(events.startsAt))
          .limit(10),
      ])
    : [[], []];
  const kinds = on ? await positionKinds(list) : new Map<number, PositionKind>();
  return (
    <section id="production-books" className="card mb-6 scroll-mt-4">
      <div className="border-b border-slate-100 p-4 sm:p-6 pb-3">
        <FeatureHeader feature="productionBooks" on={on} title="Production Books">
          {on
            ? "Upload each game's production book (.xlsx) on the game page. Crew get a Show at a Glance button on their shift with just what their position needs."
            : "Turn this on to attach each game's production book to the game and give camera ops, replay, TDs and engineers a Show at a Glance."}
        </FeatureHeader>
      </div>
      {on && (
        <div className="space-y-6 p-4 sm:p-6">
          <div>
            <h3 className="font-semibold">What Each Position Sees</h3>
            <p className="mb-3 text-sm text-slate-500">
              Camera ops and engineers see the crew cameras. Replay operators see their own machine, output and looks (matched to the name in the
              book). TDs see what changed since the last home game of the same sport. Engineers see that too, from the Engineering sheet. Names are
              guessed first; change any that are wrong.
            </p>
            <form action={savePositionKinds} className="space-y-2">
              <ul className="grid gap-2 sm:grid-cols-2">
                {list.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <label htmlFor={`kind-${p.id}`} className="min-w-0 truncate font-medium">
                      {p.name}
                    </label>
                    <select id={`kind-${p.id}`} name={`kind-${p.id}`} defaultValue={kinds.get(p.id) ?? "none"} className="input w-auto">
                      {ORDER.map((k) => (
                        <option key={k} value={k}>
                          {KIND_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
              <button className="btn-primary">Save</button>
            </form>
          </div>
          <div>
            <h3 className="font-semibold">Recent Books</h3>
            {recent.length ? (
              <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                {recent.map((b) => (
                  <li key={b.id} className="px-3 py-2">
                    <a href={`/events/${b.eventId}`} className="font-medium hover:underline">
                      {b.title}
                    </a>
                    <span className="text-slate-500">
                      {" "}
                      · Away Team {b.away} · {formatShortDay(b.startsAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-slate-500">None yet. Open a game and use Production Book for This Game.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
