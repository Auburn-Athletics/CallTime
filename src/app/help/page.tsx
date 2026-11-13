import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { CHANGES } from "@/lib/changelog";
import { helpFor } from "@/lib/help";
import { viewer } from "@/lib/permissions";
import { addDays, formatDay, today } from "@/lib/time";
import { HelpSearch } from "./help-search";

export const metadata = { title: "Help" };

/**
 * Help (Jake, 2026-11-13): answers for the tabs this person can use, a search box, and what changed in the
 * last month for them (from the changelog), so the help always matches the screens.
 */
export default async function HelpPage() {
  const me = await viewer();
  if (!me) redirect("/sign-in?next=/help");
  const role = me.role;
  const since = addDays(today(), -30);
  const changes = CHANGES.filter((c) => c.date >= since && (c.for === "all" || c.for === role || (role === "admin" && c.for === "scheduler"))).slice(
    0,
    12,
  );
  return (
    <>
      <PageHeader title="Help" subtitle="Answers for the tabs you use. Tap a question to open it." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0">
          <HelpSearch topics={helpFor(role)} />
        </div>
        <aside className="card p-4" aria-labelledby="whats-new">
          <h2 id="whats-new" className="font-semibold">
            What&apos;s New
          </h2>
          {changes.length ? (
            <ul className="mt-3 space-y-3 text-sm text-slate-600">
              {changes.map((c, i) => (
                <li key={i}>
                  <span className="block text-xs font-semibold text-slate-500">{formatDay(`${c.date} 00:00:00`)}</span>
                  {c.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Nothing new this month.</p>
          )}
        </aside>
      </div>
    </>
  );
}
