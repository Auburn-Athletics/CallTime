import Link from "next/link";
import { headers } from "next/headers";
import { Avatar, Empty, PageHeader, PERSON_TYPE_LABEL } from "@/components/ui";
import { graduationLabel, STAFF_LISTS as LISTS, staffList, type StaffList as List, type StaffSearch } from "@/lib/staff-list";
import { showColor } from "@/lib/show-colors";
import { ExportMenu } from "./export-menu";
import { BulkEditButton, BulkProvider, SelectAvatar } from "./bulk-edit";
import { StaffTabs } from "./tabs";
import { ImportStaff } from "./import-staff";
import { isAdmin, requirePage } from "@/lib/permissions";
import { approvePeople, deletePerson } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { deleteMessage, TrashIcon } from "@/components/delete-person";

export const metadata = { title: "Staff" };

/**
 * The staff master list. The side menu narrows it to everyone, people waiting
 * for approval, inactive people, or one show type and a position within it.
 */
export default async function StaffPage({ searchParams }: { searchParams: Promise<StaffSearch> }) {
  const admin = isAdmin(await requirePage("scheduler"));
  const search = await searchParams;
  const { q, list, show, positionId, people, heading, active, inactive, pending, showTypes, positions, positionsOf, inShow } =
    await staffList(search);
  const h = await headers();
  const joinUrl = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/join`;

  const href = (over: StaffSearch) => {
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
            <Link
              key={l}
              href={href({ list: l === "all" ? undefined : l })}
              className={item(!show && list === l)}
              aria-current={!show && list === l ? "page" : undefined}
            >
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
                <Link
                  href={open && !positionId ? href({}) : href({ show: String(t.id) })}
                  className={item(open && !positionId)}
                  aria-current={open && !positionId ? "page" : undefined}
                >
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
        sticky
        title="Staff"
        actions={
          admin && (
            <>
              <ImportStaff />
              <Link href="/staff/new" className="btn-primary">
                Add person
              </Link>
            </>
          )
        }
      />
      {admin && <StaffTabs />}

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

        <BulkProvider shown={admin ? people.map((p) => ({ id: p.id, name: `${p.firstName} ${p.lastName}` })) : []}>
          <div className="min-w-0 flex-1">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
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
              {admin && (
                <div className="flex gap-2 sm:flex-col sm:items-end">
                  <ExportMenu
                    query={new URLSearchParams(Object.entries(search).filter(([, v]) => v) as [string, string][]).toString()}
                    count={people.length}
                  />
                  <BulkEditButton
                    positions={positions.map((p) => ({ id: p.id, name: p.name, hourlyOnly: p.hourlyOnly }))}
                    showTypes={showTypes.map((t) => ({ id: t.id, name: t.name, positionIds: t.positions.map((x) => x.positionId) }))}
                  />
                </div>
              )}
            </div>

            {admin && list !== "pending" && pending.length > 0 && (
              <Link
                href={href({ list: "pending" })}
                className="mb-4 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100"
              >
                <span className="font-medium">
                  {pending.length} new {pending.length === 1 ? "profile" : "profiles"} waiting for approval
                </span>
                <span>Review ›</span>
              </Link>
            )}
            {list === "pending" && !show && people.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-amber-800">
                  New hires who signed up or were imported. Open a profile to review it, or approve everyone here.
                </p>
                {admin && (
                  <form action={approvePeople}>
                    {people.map((p) => (
                      <input key={p.id} type="hidden" name="ids" value={p.id} />
                    ))}
                    <ConfirmButton
                      message={`Approve all ${people.length} ${people.length === 1 ? "person" : "people"} listed? They can sign in and be scheduled in the positions on their profiles.`}
                      className="btn-primary"
                    >
                      Approve all ({people.length})
                    </ConfirmButton>
                  </form>
                )}
              </div>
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
                      {admin && list === "inactive" && <th className="px-4 py-2" aria-label="Delete" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {people.map((p) => (
                      <tr key={p.id} className="relative grid grid-cols-2 gap-x-3 gap-y-1 px-4 py-3 hover:bg-slate-50 md:table-row md:p-0">
                        <td className="col-span-2 md:px-4 md:py-2.5">
                          <div className="flex items-center gap-3">
                            {admin ? (
                              <SelectAvatar id={p.id} name={`${p.firstName} ${p.lastName}`} size={32}>
                                <Avatar person={p} size={32} />
                              </SelectAvatar>
                            ) : (
                              <Avatar person={p} size={32} />
                            )}
                            <Link
                              href={`/staff/${p.id}`}
                              className="flex items-center gap-3 font-medium text-brand after:absolute after:inset-0 hover:underline"
                            >
                              {p.lastName}, {p.firstName}
                              {!p.active && <span className="text-xs font-normal text-slate-400">Inactive</span>}
                              {!p.approved && <span className="text-xs font-normal text-amber-700">Needs approval</span>}
                            </Link>
                          </div>
                        </td>
                        <td className="text-slate-600 md:px-4 md:py-2.5 md:whitespace-nowrap">
                          {p.phone ? (
                            <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="relative z-10 hover:underline">
                              {p.phone}
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="min-w-0 truncate text-slate-600 md:px-4 md:py-2.5">
                          {p.email ? (
                            <a href={`mailto:${p.email}`} className="relative z-10 hover:underline">
                              {p.email}
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="md:px-4 md:py-2.5">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                            {PERSON_TYPE_LABEL[p.type]}
                          </span>
                        </td>
                        <td className="text-slate-600 md:px-4 md:py-2.5">
                          <span className="text-xs text-slate-400 md:hidden">Graduates </span>
                          {graduationLabel(p.graduationDate) || "—"}
                        </td>
                        {admin && !p.active && list === "inactive" && (
                          <td className="absolute top-2 right-2 md:static md:px-4 md:py-2.5 md:text-right">
                            <form action={deletePerson} className="relative z-10">
                              <input type="hidden" name="id" value={p.id} />
                              <ConfirmButton
                                message={deleteMessage(p.firstName, p.lastName)}
                                title={`Delete ${p.firstName} ${p.lastName} permanently`}
                                aria-label={`Delete ${p.firstName} ${p.lastName} permanently`}
                                className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-700"
                              >
                                <TrashIcon />
                              </ConfirmButton>
                            </form>
                          </td>
                        )}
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
        </BulkProvider>
      </div>
    </>
  );
}
