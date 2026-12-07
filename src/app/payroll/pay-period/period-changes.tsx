import Link from "next/link";
import { money } from "@/lib/money";
import type { PeriodChange } from "@/lib/pay-compare";

/**
 * Pay Period Compare (walkthrough, Dec 7, Jake picked it): before downloading for Kronos, who changed a lot from the
 * last pay period. It doesn't hold up the download; it's there so a big jump or drop gets a second look.
 */
export function PeriodChanges({ changes, lastLabel }: { changes: PeriodChange[]; lastLabel: string }) {
  const swings = changes.filter((c) => c.flag === "up" || c.flag === "down" || c.flag === "gone");
  const added = changes.filter((c) => c.flag === "new");
  if (!swings.length && !added.length) return null;
  return (
    <details className="card group mb-6 overflow-hidden">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-slate-50">
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-sm font-semibold text-amber-800 ring-1 ring-amber-200 time">
          {swings.length + added.length}
        </span>
        <span className="flex-1">
          <span className="font-semibold">Changes From Last Period</span>
          <span className="block text-sm text-slate-600">Compared with {lastLabel}. Worth a look before you download; nothing here stops it.</span>
        </span>
        <span className="text-sm text-slate-400 group-open:rotate-90" aria-hidden>
          ›
        </span>
      </summary>
      <ul className="divide-y divide-slate-100 border-t border-slate-100 text-sm">
        {[...swings, ...added]
          .sort((a, b) => Math.abs(b.diffCents) - Math.abs(a.diffCents))
          .map((c) => (
            <li key={c.personId} className="flex flex-wrap items-baseline gap-x-3 px-4 py-2">
              <Link href={`/staff/${c.personId}`} className="font-medium hover:underline">
                {c.name}
              </Link>
              <span className="text-slate-600 time">
                {money(c.lastCents)} → {money(c.nowCents)}
              </span>
              <span className="font-medium text-amber-800">
                {c.flag === "new"
                  ? "New this period"
                  : c.flag === "gone"
                    ? "Nothing this period"
                    : c.flag === "up"
                      ? `Up ${money(c.diffCents)}`
                      : `Down ${money(-c.diffCents)}`}
              </span>
            </li>
          ))}
      </ul>
    </details>
  );
}
