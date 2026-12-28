import { features } from "@/lib/features";
import Link from "next/link";
import { typeLabel } from "@/lib/employee-types";
import { headers } from "next/headers";
import { Avatar, Empty, PageHeader } from "@/components/ui";
import { graduationLabel, STAFF_LISTS as LISTS, staffList, type StaffList as List, type StaffSearch } from "@/lib/staff-list";
import { showColor } from "@/lib/show-colors";
import { ExportMenu } from "./export-menu";
import { NameSearch } from "./name-search";
import { BulkEditButton, BulkProvider, SelectAvatar } from "./bulk-edit";
import { StaffTabs } from "./tabs";
import { ImportStaff } from "./import-staff";
import { isAdmin, requirePage } from "@/lib/permissions";
import { ToastForm } from "@/components/toast-form";
import { approvePeople, deletePeople, deletePerson, resetJoinLink } from "@/app/actions";
import { joinCode } from "@/lib/settings";
import { ConfirmButton } from "@/components/confirm-button";
import { CopyButton } from "@/components/copy-button";
import { deleteMessage, TrashIcon } from "@/components/delete-person";
import { allStaffNotes, staffNotesFor } from "@/lib/data/staff-notes";
import { StaffNoteBox } from "./staff-note";
import { ScrollCue } from "@/components/scroll-cue";

export const metadata = { title: "Staff" };

/** People per page on the staff list (Jake, 2026-10-16). */
const PAGE_SIZE = 20;

/**
 * The staff master list. The side menu narrows it to everyone, people waiting
 * for approval, inactive people, or one show type and a position within it.
 */
export default async function StaffPage({ searchParams }: { searchParams: Promise<StaffSearch> }) {
  const me = await requirePage("scheduler");
  const admin = isAdmin(me);
  // Full-Time Staff Access › Emails and Staff Notes (walkthrough, Dec 7): administrators can turn these off for full-time staff.
  const contact = admin || features().staffContact;
  const search = await searchParams;
  // Employee Notes (Dec 1 list, Jake): administrators and Full-Time Staff (Dec 2 list) see every note in one place; Full-Time Staff don't see who's waiting for approval.
  const allNotes = await allStaffNotes(me);
  const { q, list, show, positionId, people, heading, active, inactive, pending, withNotes, showTypes, positions, positionsOf, inShow } =
    await staffList(search, { hidePending: !admin, noteIds: new Set(allNotes.keys()) });
  // One page of the list at a time. Search narrows the whole list first, so a match is never on a later page.
  const pages = Math.max(1, Math.ceil(people.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(search.page)) || 1));
  const onPage = people.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  // Private staff notes (Jake, 2026-11-20): schedulers and administrators only, like this whole page.
  const notes = await staffNotesFor(
    me,
    onPage.map((p) => p.id),
  );
  const h = await headers();
  const joinUrl = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/join?code=${encodeURIComponent(await joinCode())}`;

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
        {(Object.keys(LISTS) as List[])
          .filter((l) => (l === "pending" ? admin : true))
          .map((l) => {
            const n = l === "pending" ? pending.length : l === "inactive" ? inactive.length : l === "notes" ? withNotes.length : active.length;
            return (
              <Link
                key={l}
                href={href({ list: l === "all" ? undefined : l })}
                className={item(!show && list === l)}
                aria-current={!show && list === l ? "page" : undefined}
              >
                {LISTS[l]}
                <span className="time opacity-80">{n}</span>
              </Link>
            );
          })}
      </div>
      <div>
        <p className="mb-1 px-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">Show Types</p>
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
                  <span className="time opacity-80">{active.filter((p) => inShow(p, t.id)).length}</span>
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
                          <span className="time opacity-80">{active.filter((p) => inShow(p, t.id, pos.id)).length}</span>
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
          <>
            <Link href="/staff/bench-depth" className="btn-secondary">
              Bench Depth
            </Link>
            {(admin || features().clockIn) && (
            <>
              {features().clockIn && (
                <Link href="/staff/crew-attendance" className="btn-secondary">
                  Crew Attendance
                </Link>
              )}
              {admin && <ImportStaff />}
              {admin && (
                <Link href="/staff/import-history" className="btn-secondary">
                  Import Work History
                </Link>
              )}
              {admin && (
                <Link href="/staff/new" className="btn-primary">
                  Add Person
                </Link>
              )}
            </>
            )}
          </>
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
                {heading} <span className="font-normal text-slate-500">({people.length})</span>
              </h2>
              <NameSearch key={`${list}-${show?.id ?? ""}-${positionId ?? ""}`} q={q} />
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
                <span className="tally tally-wait !text-sm !text-amber-900">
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
                  <ToastForm action={approvePeople} message="Approved everyone listed.">
                    {people.map((p) => (
                      <input key={p.id} type="hidden" name="ids" value={p.id} />
                    ))}
                    <ConfirmButton
                      message={`Approve all ${people.length} ${people.length === 1 ? "person" : "people"} listed? They can sign in and be scheduled in the positions on their profiles.`}
                      className="btn-primary"
                    >
                      Approve all ({people.length})
                    </ConfirmButton>
                  </ToastForm>
                )}
              </div>
            )}

            {list === "notes" && !show && (
              <p className="mb-3 text-sm text-slate-600">
                Every private note on an employee, active or not, in one place to read through. Edit a note here and press Save. Employees and
                Full-Time Staff never see this list.
              </p>
            )}

            {list === "inactive" && !show && admin && people.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">People who can&rsquo;t sign in. Delete them one at a time, or everyone listed here.</p>
                <form action={deletePeople}>
                  {people.map((p) => (
                    <input key={p.id} type="hidden" name="ids" value={p.id} />
                  ))}
                  <ConfirmButton
                    message={`Delete all ${people.length} inactive ${people.length === 1 ? "person" : "people"} listed? They come off the Staff lists for good and their upcoming shifts become open spots. Their past shifts, clock-ins and time sheets stay in Reports and Payroll.`}
                    className="btn-danger"
                  >
                    Delete All ({people.length})
                  </ConfirmButton>
                </form>
              </div>
            )}

            {people.length === 0 ? (
              <Empty>
                {q
                  ? "No one matches that name."
                  : list === "notes" && !show
                    ? "No notes yet. Add a note to someone on All staff and it shows up here."
                    : show
                      ? `No one is set up for ${heading} yet. Open a person to approve them.`
                      : "No one here."}
              </Empty>
            ) : (
              <div className="card overflow-hidden">
                <ScrollCue>
                  <table className="w-full text-sm">
                    <thead className="hidden bg-slate-50 text-left text-xs font-medium text-slate-500 md:table-header-group">
                      <tr>
                        <th className="px-4 py-2">Name</th>
                        <th className="hidden px-4 py-2 min-[1600px]:table-cell">Phone</th>
                        {contact && <th className="px-4 py-2 max-[1399px]:hidden">Email</th>}
                        <th className="px-4 py-2">Status</th>
                        <th className="px-4 py-2">Expected graduation</th>
                        {contact && <th className="px-4 py-2">Notes</th>}
                        {admin && list === "inactive" && (
                          <th className="px-4 py-2">
                            <span className="sr-only">Delete</span>
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {onPage.map((p) => (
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
                                <span className="md:whitespace-nowrap">
                                  {p.lastName}, {p.firstName}
                                </span>
                                {!p.active && <span className="text-xs font-normal text-slate-500">Inactive</span>}
                                {!p.approved && <span className="text-xs font-normal text-amber-700">Needs approval</span>}
                              </Link>
                            </div>
                          </td>
                          {/* Phone waits for a wide screen so names stay on one line on a laptop (walkthrough, 2026-11-13); 1600px since the Notes column (2026-11-20). */}
                          <td className="text-slate-600 md:px-4 md:py-2.5 md:whitespace-nowrap md:max-[1599px]:hidden">
                            {p.phone ? (
                              <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="relative z-10 hover:underline">
                                {p.phone}
                              </a>
                            ) : (
                              "—"
                            )}
                          </td>
                          {contact && (
                            <td className="min-w-0 truncate text-slate-600 md:max-w-48 md:px-4 md:py-2.5 md:max-[1399px]:hidden">
                              {p.email ? (
                                <a href={`mailto:${p.email}`} title={p.email} className="relative z-10 hover:underline">
                                  {p.email}
                                </a>
                              ) : (
                                "—"
                              )}
                            </td>
                          )}
                          <td className="md:px-4 md:py-2.5">
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-slate-700">
                              {typeLabel(p.type, p.employeeTypeId)}
                            </span>
                          </td>
                          <td className="text-slate-600 md:px-4 md:py-2.5 md:whitespace-nowrap">
                            <span className="text-xs text-slate-500 md:hidden">Graduates </span>
                            {graduationLabel(p.graduationDate) || "—"}
                          </td>
                          {contact && (
                            <td className="col-span-2 md:w-52 md:min-w-44 md:px-4 md:py-2">
                              <StaffNoteBox
                                personId={p.id}
                                name={`${p.firstName} ${p.lastName}`}
                                body={notes.get(p.id)?.body ?? ""}
                                rows={list === "notes" && !show ? 4 : 1}
                              />
                              {list === "notes" && !show && notes.get(p.id)?.updatedByName && (
                                <p className="mt-1 text-xs text-slate-500">Last saved by {notes.get(p.id)!.updatedByName}</p>
                              )}
                            </td>
                          )}
                          {admin && !p.active && list === "inactive" && (
                            <td className="absolute top-2 right-2 md:static md:px-4 md:py-2.5 md:text-right">
                              <form action={deletePerson} className="relative z-10">
                                <input type="hidden" name="id" value={p.id} />
                                <ConfirmButton
                                  message={deleteMessage(p.firstName, p.lastName)}
                                  title={`Delete ${p.firstName} ${p.lastName} permanently`}
                                  aria-label={`Delete ${p.firstName} ${p.lastName} permanently`}
                                  className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-700"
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
                </ScrollCue>
              </div>
            )}

            {pages > 1 && (
              <Pager page={page} pages={pages} total={people.length} href={(n) => href({ ...search, page: n > 1 ? String(n) : undefined })} />
            )}

            <details className="mt-6">
              <summary className="cursor-pointer text-sm font-medium text-brand">Sign-up link for new hires</summary>
              <div className="card mt-2 p-4 text-sm">
                <p className="mb-2 text-slate-600">Send this to a new hire. Their profile shows up under Waiting for approval.</p>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <code className="block min-w-0 flex-1 rounded-lg bg-slate-100 px-3 py-2 break-all select-all">{joinUrl}</code>
                  <CopyButton text={joinUrl} className="btn-primary shrink-0" />
                </div>
                {admin && (
                  <form action={resetJoinLink} className="mt-3">
                    <p className="mb-2 text-slate-600">If the link got passed around, get a new one. The old link stops working.</p>
                    <ConfirmButton
                      message="Make a new link? The old link stops working, so send the new one to anyone still signing up."
                      className="btn-secondary"
                    >
                      Get a New Link
                    </ConfirmButton>
                  </form>
                )}
              </div>
            </details>
          </div>
        </BulkProvider>
      </div>
    </>
  );
}

/** ‹ 1 2 3 › under the staff list, with which people are showing. */
function Pager({ page, pages, total, href }: { page: number; pages: number; total: number; href: (n: number) => string }) {
  const arrow = (n: number, label: string, text: string) =>
    n < 1 || n > pages ? (
      <span className="rounded-lg px-3 py-1.5 text-slate-300" aria-hidden>
        {text}
      </span>
    ) : (
      <Link href={href(n)} aria-label={label} className="rounded-lg px-3 py-1.5 font-medium text-brand hover:bg-slate-100">
        {text}
      </Link>
    );
  // Every page when there are a few; otherwise the first, the last and the ones around this one.
  const shown = (pages <= 7 ? Array.from({ length: pages }, (_, i) => i + 1) : [...new Set([1, page - 1, page, page + 1, pages])])
    .filter((n) => n >= 1 && n <= pages)
    .sort((a, b) => a - b);
  return (
    <nav aria-label="Staff pages" className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
      <p className="text-slate-500">
        {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
      </p>
      <div className="flex items-center gap-1">
        {arrow(page - 1, "Previous page", "‹")}
        {shown.map((n, i) => (
          <span key={n} className="flex items-center gap-1">
            {i > 0 && n - shown[i - 1] > 1 && <span className="px-1 text-slate-500">…</span>}
            {n === page ? (
              <span aria-current="page" className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white">
                {n}
              </span>
            ) : (
              <Link href={href(n)} aria-label={`Page ${n}`} className="rounded-lg px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100">
                {n}
              </Link>
            )}
          </span>
        ))}
        {arrow(page + 1, "Next page", "›")}
      </div>
    </nav>
  );
}
