import Link from "next/link";
import { headers } from "next/headers";
import { Avatar, Empty, PageHeader, PERSON_TYPE_LABEL } from "@/components/ui";
import { listPeople, listPositions, listShowTypes } from "@/lib/data";
import { showColor } from "@/lib/show-colors";
import { formatShortDay, timeSince, today } from "@/lib/time";

export const metadata = { title: "Staff" };

type Search = { q?: string; position?: string; show?: string; type?: string; inactive?: string };

export default async function StaffPage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const { q = "", position, show, type, inactive } = search;
  const [roster, pending, allPositions, showTypes] = await Promise.all([
    listPeople({ includeInactive: inactive === "1" }),
    listPeople({ pendingOnly: true }),
    listPositions(),
    listShowTypes(),
  ]);
  const h = await headers();
  const joinUrl = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/join`;
  const day = today();
  const positionName = new Map(allPositions.map((p) => [p.id, p.name]));
  const positionId = Number(position) || undefined;
  const showId = Number(show) || undefined;
  const selectedShow = showTypes.find((t) => t.id === showId);
  const people = roster.filter(
    (p) =>
      (!q || p.name.toLowerCase().includes(q.toLowerCase())) &&
      (!positionId || p.positionIds.includes(positionId)) &&
      (!showId || p.showTypeIds.includes(showId)) &&
      (!type || p.type === type),
  );

  const href = (over: Partial<Search>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...search, ...over })) if (v) params.set(k, v);
    const qs = params.toString();
    return qs ? `/staff?${qs}` : "/staff";
  };

  return (
    <>
      <PageHeader
        title="Staff"
        subtitle={
          selectedShow
            ? `${people.length} of ${roster.length} approved for ${selectedShow.name}`
            : `Master list · ${roster.length} ${inactive === "1" ? "people" : "active people"}`
        }
        actions={
          <Link href="/staff/new" className="btn-primary">
            Add person
          </Link>
        }
      />

      {pending.length > 0 && (
        <section className="card mb-6 border-amber-200 bg-amber-50">
          <h2 className="border-b border-amber-200 px-4 py-3 text-sm font-semibold text-amber-900">
            {pending.length} new {pending.length === 1 ? "profile" : "profiles"} to review
          </h2>
          <ul className="divide-y divide-amber-100">
            {pending.map((p) => (
              <li key={p.id}>
                <Link href={`/staff/${p.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-amber-100/50">
                  <Avatar person={p} />
                  <span className="flex-1">
                    <span className="font-medium">{p.name}</span>
                    <span className="block text-amber-800">{[PERSON_TYPE_LABEL[p.type], p.email].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="text-amber-900">Review ›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="mb-6">
        <summary className="cursor-pointer text-sm font-medium text-brand">Sign-up link for new hires</summary>
        <div className="card mt-2 p-4 text-sm">
          <p className="mb-2 text-slate-600">Send this to a new hire. Their profile shows up here for you to approve.</p>
          <code className="block rounded-lg bg-slate-100 px-3 py-2 break-all select-all">{joinUrl}</code>
        </div>
      </details>

      <div className="mb-3 flex flex-wrap gap-2" aria-label="Approved for show type">
        <Link
          href={href({ show: undefined })}
          className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ${
            !showId ? "bg-brand text-white ring-brand" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
          }`}
        >
          Everyone
        </Link>
        {showTypes.map((t) => (
          <Link
            key={t.id}
            href={href({ show: String(t.id) })}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ${
              showId === t.id ? "bg-brand text-white ring-brand" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${showColor(t.color).dot}`} />
            {t.name}
          </Link>
        ))}
      </div>

      <form className="mb-4 flex flex-wrap items-center gap-2">
        {show && <input type="hidden" name="show" value={show} />}
        <input name="q" defaultValue={q} placeholder="Search by name" className="input w-auto max-w-xs flex-1" aria-label="Search by name" />
        <select name="position" defaultValue={position ?? ""} className="input w-auto" aria-label="Position">
          <option value="">All positions</option>
          {allPositions.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select name="type" defaultValue={type ?? ""} className="input w-auto" aria-label="Type">
          <option value="">All employee types</option>
          <option value="full_time">Full-time</option>
          <option value="tes">TES</option>
          <option value="student">Students</option>
        </select>
        <label className="inline-flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" name="inactive" value="1" defaultChecked={inactive === "1"} className="accent-brand" />
          Include inactive
        </label>
        <button className="btn-secondary">Filter</button>
      </form>

      {people.length === 0 ? (
        <Empty>{selectedShow ? `No one is approved for ${selectedShow.name} yet. Open a person to approve them.` : "No one matches."}</Empty>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="hidden bg-slate-50 text-left text-xs font-medium text-slate-500 md:table-header-group">
              <tr>
                <th className="px-4 py-2">Name</th>
                <th className="px-4 py-2">Type</th>
                <th className="px-4 py-2">Positions</th>
                <th className="px-4 py-2">Approved show types</th>
                <th className="px-4 py-2">Joined</th>
                <th className="px-4 py-2">Contact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {people.map((p) => (
                <tr key={p.id} className="flex flex-col gap-0.5 px-4 py-3 md:table-row md:p-0">
                  <td className="md:px-4 md:py-3">
                    <div className="flex items-center gap-3">
                      <Avatar person={p} size={32} />
                      <Link href={`/staff/${p.id}`} className="font-medium text-brand hover:underline">
                        {p.name}
                      </Link>
                      {!p.active && <span className="text-xs text-slate-400">Inactive</span>}
                    </div>
                  </td>
                  <td className="text-slate-500 md:px-4 md:py-3">
                    {PERSON_TYPE_LABEL[p.type]}
                    {p.bannerId && <span className="block text-xs">Banner {p.bannerId}</span>}
                  </td>
                  <td className="text-slate-600 md:px-4 md:py-3">
                    {p.positionIds.map((id) => positionName.get(id)).filter(Boolean).join(", ") || "—"}
                  </td>
                  <td className="md:px-4 md:py-3">
                    <div className="flex flex-wrap gap-1">
                      {showTypes
                        .filter((t) => p.showTypeIds.includes(t.id))
                        .map((t) => (
                          <span
                            key={t.id}
                            title={t.name}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ring-1 ring-inset ${showColor(t.color).chip}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${showColor(t.color).dot}`} />
                            {t.name}
                          </span>
                        ))}
                      {p.showTypeIds.length === 0 && <span className="text-xs text-slate-400">None yet</span>}
                    </div>
                  </td>
                  <td className="text-slate-500 md:px-4 md:py-3">
                    <span className="md:hidden">Joined </span>
                    {formatShortDay(`${p.joinedOn} 00:00:00`)} {p.joinedOn.slice(0, 4)}
                    <span className="block text-xs">{timeSince(p.joinedOn, day)}</span>
                  </td>
                  <td className="text-slate-500 md:px-4 md:py-3">
                    {p.email && (
                      <a href={`mailto:${p.email}`} className="hover:underline">
                        {p.email}
                      </a>
                    )}
                    {p.phone && <span className="block">{p.phone}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
