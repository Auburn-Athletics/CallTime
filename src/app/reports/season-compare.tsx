import Link from "next/link";
import { Empty } from "@/components/ui";
import { seasonComparison, type SeasonRow } from "@/lib/data";
import { formatHours } from "@/lib/time";

function Table({ title, rows, seasons, link }: { title: string; rows: SeasonRow[]; seasons: string[]; link?: boolean }) {
  return (
    <section className="card mb-6">
      <h2 className="border-b border-slate-100 p-4 font-semibold">{title}</h2>
      {rows.length ? (
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-2">
                  {link ? "Name" : "Sport"}
                </th>
                {seasons.map((s) => (
                  <th key={s} scope="col" className="px-4 py-2 text-right">
                    {s}
                  </th>
                ))}
                <th scope="col" className="px-4 py-2 text-right">
                  Change
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const last = r.hours.length - 1;
                const diff = r.hours[last] - r.hours[last - 1];
                return (
                  <tr key={r.key}>
                    <td className="px-4 py-2">
                      {link ? (
                        <Link href={`/staff/${r.key}`} className="hover:underline">
                          {r.name}
                        </Link>
                      ) : (
                        r.name
                      )}
                    </td>
                    {r.hours.map((h, i) => (
                      <td key={i} className="px-4 py-2 text-right time">
                        {formatHours(h)} <span className="text-xs text-slate-500">({r.shifts[i]})</span>
                      </td>
                    ))}
                    <td className="px-4 py-2 text-right font-medium time">
                      {diff === 0 ? "same" : `${diff > 0 ? "+" : "−"}${formatHours(Math.abs(diff))}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-4">
          <Empty>No finished shifts in these seasons.</Empty>
        </div>
      )}
    </section>
  );
}

/**
 * Season Over Season (Dec 21 list, Jake): hours (and shifts, in brackets) for each of the last four seasons, per person and
 * per sport. A season runs August 1 to July 31. The newest season is still going, so Change compares it so far with the
 * one before it in full.
 */
export async function SeasonCompare() {
  const { seasons, people, sports } = await seasonComparison(4);
  const labels = seasons.map((s) => s.label);
  return (
    <>
      <p className="mb-4 text-sm text-slate-600">
        Hours worked (shifts in brackets) in each season, August 1 to July 31. Counts confirmed shifts that have ended and weren&apos;t marked no-show
        or excused. Hours imported from Humanity&apos;s Work History aren&apos;t included. The newest season is still going, so Change is that season
        so far against the whole one before it.
      </p>
      <Table title="By Sport" rows={sports} seasons={labels} />
      <Table title="By Person" rows={people} seasons={labels} link />
    </>
  );
}
