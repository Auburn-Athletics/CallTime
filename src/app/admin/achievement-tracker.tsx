import Link from "next/link";
import { achievementTracker, listAchievements } from "@/lib/achievements";
import { formatDay } from "@/lib/time";

/**
 * Admin settings › Achievements (Jake, 2026-10-29): every employee and the achievements they've earned.
 * Pick one achievement to see who has it, and sort by name or by most earned.
 */
export async function AchievementTracker({ only, sort }: { only?: string; sort?: string }) {
  const [rows, all] = await Promise.all([achievementTracker(), listAchievements()]);
  const pick = all.find((a) => String(a.id) === only);
  const most = sort === "most";
  const shown = rows
    .map((p) => ({ ...p, earned: pick ? p.earned.filter((e) => e.achievementId === pick.id) : p.earned }))
    .sort((a, b) => (most ? b.earned.length - a.earned.length : 0) || a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
  const total = shown.reduce((n, p) => n + p.earned.length, 0);
  const withAny = shown.filter((p) => p.earned.length > 0).length;
  const link = (over: { a?: string; sort?: string }) => {
    const q = new URLSearchParams({ section: "achievements" });
    const a = "a" in over ? over.a : only;
    const s = "sort" in over ? over.sort : sort;
    if (a) q.set("a", a);
    if (s) q.set("sort", s);
    return `/admin?${q}`;
  };
  return (
    <section id="achievements" className="card mb-6 scroll-mt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-slate-100 p-4 sm:p-6 pb-3">
        <div>
          <h2 className="text-lg font-semibold">Achievement Tracker</h2>
          <p className="text-sm text-slate-500">
            {pick
              ? `${withAny} of ${shown.length} ${shown.length === 1 ? "person has" : "people have"} ${pick.badge} ${pick.name}.`
              : `${total} ${total === 1 ? "achievement" : "achievements"} earned by ${withAny} of ${shown.length} ${shown.length === 1 ? "person" : "people"}.`}
          </p>
        </div>
        <Link href="/staff/achievements" className="text-sm font-medium whitespace-nowrap text-brand hover:underline">
          Manage achievements ›
        </Link>
      </div>
      <form action="/admin" className="flex flex-wrap items-end gap-3 border-b border-slate-100 px-4 sm:px-6 py-3">
        <input type="hidden" name="section" value="achievements" />
        {sort && <input type="hidden" name="sort" value={sort} />}
        <label className="block">
          <span className="label">Achievement</span>
          <select name="a" defaultValue={pick ? String(pick.id) : ""} className="input">
            <option value="">All achievements</option>
            {all.map((a) => (
              <option key={a.id} value={a.id}>
                {a.badge} {a.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn-secondary">Show</button>
        <span className="ml-auto flex gap-1 text-sm" role="group" aria-label="Sort">
          <Link
            href={link({ sort: undefined })}
            className={`rounded-md px-2 py-1 ${most ? "text-brand hover:bg-slate-100" : "bg-slate-100 font-medium"}`}
          >
            A–Z
          </Link>
          <Link
            href={link({ sort: "most" })}
            className={`rounded-md px-2 py-1 ${most ? "bg-slate-100 font-medium" : "text-brand hover:bg-slate-100"}`}
          >
            Most earned
          </Link>
        </span>
      </form>
      {shown.length === 0 ? (
        <p className="p-4 sm:p-6 text-sm text-slate-500">No one on staff yet.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="hidden bg-slate-50 text-left text-xs font-medium text-slate-500 md:table-header-group">
            <tr>
              <th className="px-4 sm:px-6 py-2">Employee</th>
              <th className="px-3 py-2 text-right">Earned</th>
              <th className="px-4 sm:px-6 py-2">Achievements</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((p) => (
              <tr key={p.id} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-4 sm:px-6 py-3 md:table-row md:p-0">
                <td className="font-medium md:px-6 md:py-3">
                  <Link href={`/staff/${p.id}`} className="text-brand hover:underline">
                    {p.lastName}, {p.firstName}
                  </Link>
                </td>
                <td className="text-right text-slate-600 time md:px-3 md:py-3">{p.earned.length}</td>
                <td className="col-span-2 md:px-6 md:py-3">
                  {p.earned.length ? (
                    <ul className="flex flex-wrap gap-2">
                      {p.earned.map((e) => (
                        <li
                          key={e.id}
                          title={`${e.detail ?? e.description ?? e.name}${e.awardedBy ? ` · from ${e.awardedBy}` : ""}`}
                          className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-900 ring-1 ring-amber-200 ring-inset"
                        >
                          <span aria-hidden>{e.badge}</span>
                          <span className="font-medium">{e.name}</span>
                          <span className="text-amber-900">· {formatDay(e.awardedAt)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-slate-500">{pick ? "Not yet" : "None yet"}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
