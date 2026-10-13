import Link from "next/link";
import { headers } from "next/headers";
import { Avatar, Empty, PageHeader, PERSON_TYPE_LABEL } from "@/components/ui";
import { listPeople, listPositions, listShowTypesWithPositions, type PersonWithPositions } from "@/lib/data";
import { showColor } from "@/lib/show-colors";

export const metadata = { title: "Staff" };

type Search = { q?: string; list?: string; show?: string; position?: string };
const LISTS = { all: "All staff", pending: "Waiting for approval", inactive: "Inactive" } as const;
type List = keyof typeof LISTS;

const graduation = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : "—";

/**
 * The staff master list. The side menu narrows it to everyone, people waiting
 * for approval, inactive people, or one show type and a position within it.
 */
export default async function StaffPage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const q = search.q?.trim() ?? "";
  const list: List = search.list && search.list in LISTS ? (search.list as List) : "all";
  const [everyone, pending, positions, showTypes] = await Promise.all([
    listPeople({ includeInactive: true }),
    listPeople({ pendingOnly: true }),
    listPositions(),
    listShowTypesWithPositions(),
  ]);
  const active = everyone.filter((p) => p.active);
  const inactive = everyone.filter((p) => !p.active);
  const h = await headers();
  const joinUrl = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/join`;

  const showId = Number(search.show) || undefined;
  const show = showTypes.find((t) => t.id === showId);
  const positionId = show ? Number(search.position) || undefined : undefined;
  // Positions listed under a show type: the ones it uses, or all of them if it has none set.
  const positionsOf = (t: (typeof showTypes)[number]) =>
    t.positions.length ? t.positions.map((p) => ({ id: p.positionId, name: p.positionName })) : positions.map((p) => ({ id: p.id, name: p.name }));
  const inShow = (p: PersonWithPositions, typeId: number, posId?: number) =>
    p.showTypeIds.includes(typeId) && (!posId || p.positionIds.includes(posId));

  const base = show ? active.filter((p) => inShow(p, show.id, positionId)) : list === "pending" ? pending : list === "inactive" ? inactive : active;
  const people = q ? base.filter((p) => `${p.firstName} ${p.lastName} ${p.lastName}, ${p.firstName}`.toLowerCase().includes(q.toLowerCase())) : base;
  const positionName = positionId ? positionsOf(show!).find((p) => p.id === positionId)?.name : undefined;
  const heading = show ? `${show.name}${positionName ? ` · ${positionName}` : ""}` : LISTS[list];

  const href = (over: Search) => {
    const params = new URLSearchParams(Object.entries(over).filter(([, v]) => v) as [string, string][]);
    const qs = params.toString();
    return qs ? `/staff?${qs}` : "/staff";
  };
  const item = (on: boolean) =>
    `flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm ${on ? "bg-brand text-white font-medium" : "text-slate-700 hover:bg-slate-100"}`;

  const menu = (
    <nav className="space-y-4" aria-label="Staff lists">
      <div className="space-y-0.5">
        {(Object.keys(LISTS) as List[]).map((l) => {
          const n = l === "pending" ? pending.length : l === "inactive" ? inactive.length : active.length;
          return (
            <Link key={l} href={href({ list: l === "all" ? undefined : l })} className={item(!show && list === l)} aria-current={!show && list === l ? "page" : undefined}>
              {LISTS[l]}
              <span className="tabular-nums opacity-70">{n}</span>
            </Link>
          );
        })}
      </div>
      <div>
        <p className="mb-1 px-3 text-xs font-semibold tracking-wide text-slate-400 uppercase">Show types</p>
        <ul className="space-y-0.5">
          {showTypes.map((t) => {
            const open = show?.id === t.id;
            return (
              <li key={t.id}>
                <Link href={open && !positionId ? href({}) : href({ show: String(t.id) })} className={item(open && !positionId)} aria-current={open && !positionId ? "page" : undefined}>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${showColor(t.color).dot}`} />
                    <span className="truncate">{t.name}</span>
                  </span>
                  <span className="tabular-nums opacity-70">{active.filter((p) => inShow(p, t.id)).length}</span>
                </Link>
                {open && (
                  <ul className="mt-0.5 ml-5 space-y-0.5 border-l border-slate-200 pl-2">
                    {positionsOf(t).map((pos) => (
                      <li key={pos.id}>
                        <Link
                          href={href({ show: String(t.id), position: positionId === pos.id ? undefined : String(pos.id) })}
                          className={item(positionId === pos.id)}
                          aria-current={positionId === pos.id ? "page" : undefined}
                        >
                          <span className="truncate">{pos.name}</span>
                          <span className="tabular-nums opacity-70">{active.filter((p) => inShow(p, t.id, pos.id)).length}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );

  return (
    <>
      <PageHeader
        title="Staff"
        actions={
          <Link href="/staff/new" className="btn-primary">
            Add person
          </Link>
        }
      />

      <div className="lg:flex lg:items-start lg:gap-6">
        <aside className="mb-4 lg:sticky lg:top-6 lg:mb-0 lg:w-64 lg:shrink-0">
          <details className="lg:hidden">
            <summary className="btn-secondary w-full cursor-pointer list-none">
              Showing: {heading} ({people.length}) ▾
            </summary>
            <div className="card mt-2 p-2">{menu}</div>
          </details>
          <div className="card hidden p-2 lg:block">{menu}</div>
        </aside>

        <div className="min-w-0 flex-1">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">
              {heading} <span className="font-normal text-slate-400">({people.length})</span>
            </h2>
            <form action="/staff" className="flex w-full gap-2 sm:w-auto">
              {list !== "all" && !show && <input type="hidden" name="list" value={list} />}
              {show && <input type="hidden" name="show" value={show.id} />}
              {positionId && <input type="hidden" name="position" value={positionId} />}
              <input type="search" name="q" defaultValue={q} placeholder="Search by name" className="input sm:w-64" aria-label="Search by name" />
              <button className="btn-secondary">Search</button>
            </form>
          </div>

          {list !== "pending" && pending.length > 0 && (
            <Link href={href({ list: "pending" })} className="mb-4 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100">
              <span className="font-medium">
                {pending.length} new {pending.length === 1 ? "profile" : "profiles"} waiting for approval
              </span>
              <span>Review ›</span>
            </Link>
          )}
          {list === "pending" && !show && people.length > 0 && (
            <p className="mb-3 text-sm text-amber-800">New hires who signed up. Open a profile to review and approve it.</p>
          )}

          {people.length === 0 ? (
            <Empty>
              {q ? "No one matches that name." : show ? `No one is set up for ${heading} yet. Open a person to approve them.` : "No one here."}
            </Empty>
          ) : (
            <div className="card overflow-hidden">
              <table className="w-full text-sm">
                <thead className="hidden bg-slate-50 text-left text-xs font-medium text-slate-500 md:table-header-group">
                  <tr>
                    <th className="px-4 py-2">Name</th>
                    <th className="px-4 py-2">Phone</th>
                    <th className="px-4 py-2">Email</th>
                    <th className="px-4 py-2">Status</th>
                    <th className="px-4 py-2">Expected graduation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {people.map((p) => (
                    <tr key={p.id} className="grid grid-cols-2 gap-x-3 gap-y-1 px-4 py-3 md:table-row md:p-0">
                      <td className="col-span-2 md:px-4 md:py-2.5">
                        <Link href={`/staff/${p.id}`} className="flex items-center gap-3 font-medium text-brand hover:underline">
                          <Avatar person={p} size={32} />
                          {p.lastName}, {p.firstName}
                          {!p.active && <span className="text-xs font-normal text-slate-400">Inactive</span>}
                          {!p.approved && <span className="text-xs font-normal text-amber-700">Needs approval</span>}
                        </Link>
                      </td>
                      <td className="text-slate-600 md:px-4 md:py-2.5 md:whitespace-nowrap">
                        {p.phone ? (
                          <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">
                            {p.phone}
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="min-w-0 truncate text-slate-600 md:px-4 md:py-2.5">
                        {p.email ? (
                          <a href={`mailto:${p.email}`} className="hover:underline">
                            {p.email}
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="md:px-4 md:py-2.5">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{PERSON_TYPE_LABEL[p.type]}</span>
                      </td>
                      <td className="text-slate-600 md:px-4 md:py-2.5">
                        <span className="text-xs text-slate-400 md:hidden">Graduates </span>
                        {graduation(p.graduationDate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <details className="mt-6">
            <summary className="cursor-pointer text-sm font-medium text-brand">Sign-up link for new hires</summary>
            <div className="card mt-2 p-4 text-sm">
              <p className="mb-2 text-slate-600">Send this to a new hire. Their profile shows up under Waiting for approval.</p>
              <code className="block rounded-lg bg-slate-100 px-3 py-2 break-all select-all">{joinUrl}</code>
            </div>
          </details>
        </div>
      </div>
    </>
  );
}
