import Link from "next/link";
import { Empty, PageHeader } from "@/components/ui";
import { BENCH_GAMES, THIN_BELOW, benchDepth } from "@/lib/bench-depth";
import { isAdmin, requirePage } from "@/lib/permissions";
import { formatShortDay, today } from "@/lib/time";
import { StaffTabs } from "../tabs";

export const metadata = { title: "Bench Depth" };

/**
 * Bench Depth (Dec 27 list, Jake): for each position, how many people are trained, who they are, and how many are free for
 * the next games. A reference for Full-Time Staff and administrators, not a scheduling tool; no pay is shown.
 */
export default async function BenchDepthPage() {
  const me = await requirePage("scheduler");
  const admin = isAdmin(me);
  const { games, rows } = await benchDepth(today());
  const thin = rows.filter((r) => r.thin);

  return (
    <>
      <PageHeader title="Bench Depth" subtitle={`Trained people per position and who is free for the next ${BENCH_GAMES} games`} />
      {admin && <StaffTabs />}
      <section className="card">
        <p className="border-b border-slate-100 p-4 text-sm text-slate-500">
          {thin.length
            ? `${thin.length} ${thin.length === 1 ? "position has" : "positions have"} fewer than ${THIN_BELOW} trained people. `
            : `Every position has at least ${THIN_BELOW} trained people. `}
          Free means no day off, unavailable time or overlapping shift on file, so someone who hasn&apos;t entered availability counts as free. It
          also counts people already crewed on that position. Use it to see depth, not to crew a game.
        </p>
        {rows.length ? (
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-2">Position</th>
                  <th className="px-4 py-2 text-right">Trained</th>
                  {games.map((g) => (
                    <th key={g.id} className="px-4 py-2 text-right">
                      <Link href={`/events/${g.id}`} className="hover:underline">
                        {formatShortDay(g.callTime)}
                      </Link>
                      <span className="block max-w-32 truncate font-normal" title={g.title}>
                        {g.title}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.positionId} className="align-top">
                    <td className="px-4 py-2">
                      <span className="font-medium">{r.name}</span>
                      {r.thin && (
                        <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">Thin</span>
                      )}
                      <span className="block text-xs text-slate-500">{r.trained.map((p) => p.name).join(", ") || "No one trained yet"}</span>
                      {r.suggestions.length > 0 && (
                        <span className="block text-xs text-slate-500">Could cross-train: {r.suggestions.map((p) => p.name).join(", ")}</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right time">{r.trained.length}</td>
                    {r.free.map((n, i) => (
                      <td key={games[i].id} className="px-4 py-2 text-right time">
                        {n == null ? <span className="text-slate-400">–</span> : n}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No positions are used by a game show type yet.</Empty>
        )}
        {rows.length > 0 && games.length === 0 && <p className="p-4 text-sm text-slate-500">No upcoming games to compare yet.</p>}
      </section>
    </>
  );
}
