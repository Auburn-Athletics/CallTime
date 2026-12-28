import { features } from "@/lib/features";
import { seasonOf, seasonStats } from "@/lib/season-stats";
import { AttendanceLine } from "@/app/reports/attendance";
import { SeasonStatsCard } from "@/components/season-stats";
import { typeLabel } from "@/lib/employee-types";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { ToastForm } from "@/components/toast-form";
import { addUnavailable, approvePerson, deletePerson, rejectPerson, removeUnavailable, resetScheduleLink, setPersonActive } from "@/app/actions";
import { deleteMessage, TrashIcon } from "@/components/delete-person";
import { ActivityList } from "@/components/activity-list";
import { ConfirmButton } from "@/components/confirm-button";
import { listAudit } from "@/lib/audit";
import { Avatar, Empty, SegmentTabs } from "@/components/ui";
import { attendanceItems, getPerson, hoursWorked, workHistoryFor } from "@/lib/data";
import { WorkHistorySection } from "@/components/work-history";
import { graduationLabel } from "@/lib/staff-list";
import { addDays, formatDay, formatHours, timeSince, today, nowLocal } from "@/lib/time";
import { AssignmentsSection, HourLimitSection, profileData, PscRateSection, ShiftSections } from "./profile-parts";
import { can, isAdmin, listCustomRoles, requirePage, schedulerScope } from "@/lib/permissions";
import { PermissionForm } from "@/app/admin/permissions";
import { PersonCertifications } from "@/components/certifications";
import { certsOfPerson, listCertifications, missingCertsOf } from "@/lib/certifications";
import { Badges, GiveAchievementButton } from "@/components/achievements";
import { achievementsOf, listAchievements } from "@/lib/achievements";
import { calendarFeedPath, calendarToken } from "@/lib/calendar-feed";
import { CalendarFeedCard } from "@/components/calendar-feed";
import { TwoStepAdminRow } from "@/components/two-step-admin";
import { twoStepStatus } from "@/lib/two-step";
import { staffNotesFor } from "@/lib/data/staff-notes";
import { StaffNoteBox } from "../staff-note";
import { AddedNotice } from "@/components/added-notice";

export default async function PersonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ added?: string }> }) {
  const me = await requirePage("scheduler");
  const admin = isAdmin(me);
  // Banner ID and pay are for administrators and the Payroll role, not every scheduler (security review, 2026-11-18).
  const pay = can(me, "payroll");
  const { id } = await params;
  const { added } = (await searchParams) ?? {};
  const person = await getPerson(Number(id), { here: true });
  if (!person) notFound();
  const scope = admin ? await schedulerScope(person.id) : null;
  const roles = admin ? await listCustomRoles() : [];
  const day = today();
  const seasonDates = seasonOf(day);
  const [data, worked, certs, certTypes, missingCerts, earned, allAchievements, season, attendance, pastWork] = await Promise.all([
    profileData(person, day),
    hoursWorked(person.id, addDays(day, 1)),
    certsOfPerson(person.id),
    listCertifications(),
    missingCertsOf(person.id),
    achievementsOf(person.id),
    admin ? listAchievements() : [],
    seasonStats(person.id, nowLocal()),
    // Late arrivals and no-shows this season, for administrators (Jake, 2026-11-13).
    admin ? attendanceItems(seasonDates.from.slice(0, 10), seasonDates.to.slice(0, 10), person.id) : [],
    // Shifts worked before CallTime, imported from Humanity (Jake, 2026-11-23).
    workHistoryFor(person.id),
  ]);
  const futureOff = person.unavailable.filter((u) => u.day >= day);
  const history = admin ? await listAudit({ personId: person.id, limit: 25 }) : [];
  const twoStepOn = admin && (await twoStepStatus(person.id)).on;
  const note = (await staffNotesFor(me, [person.id])).get(person.id);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  // Their synced calendar link, for administrators to send or reset (Jake, 2026-11-20).
  const calToken = admin && person.approved ? await calendarToken(person) : null;

  const details: [string, React.ReactNode][] = [
    ["Full name", `${person.lastName}, ${person.firstName}`],
    ["Employee status", typeLabel(person.type, person.employeeTypeId)],
    [
      "Phone",
      person.phone ? (
        <a href={`tel:${person.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">
          {person.phone}
        </a>
      ) : (
        "—"
      ),
    ],
    // Full-Time Staff Access (walkthrough, Dec 7): an administrator can keep emails from full-time staff.
    ...(admin || features().staffContact
      ? [
          [
            "Email",
            <a key="email" href={`mailto:${person.email}`} className="break-all hover:underline">
              {person.email}
            </a>,
          ] as [string, React.ReactNode],
        ]
      : []),
    ...(person.type === "student" ? [["Expected graduation", graduationLabel(person.graduationDate) || "—"] as [string, string]] : []),
    // Student ID: administrators and the Payroll role only (security review, 2026-11-18).
    ...(pay && person.type === "student" && person.bannerId ? [["Banner ID", person.bannerId] as [string, string]] : []),
  ];

  return (
    <>
      <Link href="/staff" className="mb-3 inline-block text-sm text-brand hover:underline">
        ‹ Staff
      </Link>
      {added && admin && <AddedNotice name={`${person.firstName} ${person.lastName}`} href={`/staff/${person.id}`} />}

      <header className="mb-6 overflow-hidden rounded-xl bg-brand text-white shadow-sm">
        <div className="flex flex-wrap items-center gap-4 p-5">
          <div className="rounded-full ring-4 ring-white/20">
            <Avatar person={person} size={72} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              {person.lastName}, {person.firstName}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-white/80">
              {typeLabel(person.type, person.employeeTypeId)}
              {!person.active && <span className="rounded-full bg-red-500/90 px-2 py-0.5 text-xs font-medium text-white">Account disabled</span>}
              {!person.approved && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-medium text-amber-950">Needs approval</span>}
            </p>
          </div>
          {/* See What They See (Jake, 2026-11-26): their Dashboard, read-only. The Dashboard checks it again. */}
          {admin && person.active && person.approved && person.role !== "admin" && person.id !== me.id && (
            <Link
              href={`/?as=${person.id}`}
              className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-medium text-white ring-1 ring-white/30 hover:bg-white/25"
            >
              See What They See
            </Link>
          )}
          {/* Disable Account up top on each profile, administrators only (Jake, 2026-11-20). setPersonActive checks it again. */}
          {admin && person.approved && person.id !== me.id && (
            <form action={setPersonActive}>
              <input type="hidden" name="id" value={person.id} />
              <input type="hidden" name="active" value={String(!person.active)} />
              {person.active ? (
                <ConfirmButton
                  message={`Disable ${person.name}'s account? They're signed out right away, can't sign in, come off the schedule options and can't clock in. You can enable it again any time.`}
                  className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-medium text-white ring-1 ring-white/30 hover:bg-white/25"
                >
                  Disable Account
                </ConfirmButton>
              ) : (
                <button className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-brand hover:bg-white/90">Enable Account</button>
              )}
            </form>
          )}
        </div>
        <SegmentTabs
          label="Profile"
          className="px-5 pb-4"
          items={[
            { href: `/staff/${person.id}`, label: "Overview", on: true },
            ...(admin ? [{ href: `/staff/${person.id}/edit`, label: "Edit details", on: false }] : []),
            { href: `/schedule?view=list&person=${person.id}`, label: "View schedule", on: false },
          ]}
        />
      </header>
      <SeasonStatsCard stats={season} name={person.firstName} badges={earned.length} />
      {admin && (
        <section className="card mb-6 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">Attendance · {seasonDates.label}</h2>
            <p className="text-sm text-slate-500 time">
              {attendance.filter((a) => a.kind === "no_show").length} no-shows · {attendance.filter((a) => a.kind === "late").length} late ·{" "}
              {attendance.filter((a) => a.kind === "excused").length} excused
            </p>
          </div>
          {attendance.length ? (
            <ul className="mt-3 space-y-1 text-sm text-slate-600">
              {attendance.slice(0, 10).map((item, i) => (
                <AttendanceLine key={i} item={item} />
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-500">On time for every shift this season.</p>
          )}
          {attendance.length > 10 && (
            <Link
              href={`/reports?report=attendance&from=${seasonDates.from.slice(0, 10)}&to=${day}`}
              className="mt-2 inline-block text-sm font-medium text-brand hover:underline"
            >
              See all in Reports
            </Link>
          )}
        </section>
      )}

      {admin && !person.approved && (
        <div className="card mb-6 border-amber-200 bg-amber-50 p-4">
          <p className="font-medium text-amber-900">New profile waiting for approval</p>
          <p className="mt-1 text-sm text-amber-800">
            Pick their show types and positions below and save, then approve them to make them schedulable.
          </p>
          <div className="mt-3 flex gap-2">
            <ToastForm action={approvePerson} message={`Approved ${person.name}. They can sign in and be scheduled.`}>
              <input type="hidden" name="id" value={person.id} />
              <button className="btn-primary">Approve</button>
            </ToastForm>
            <form action={rejectPerson}>
              <input type="hidden" name="id" value={person.id} />
              <ConfirmButton message={`Delete ${person.name}'s profile?`} className="btn-danger">
                Delete Profile
              </ConfirmButton>
            </form>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="min-w-0 space-y-6 lg:col-span-3">
          <section className="card">
            <div className="flex items-center justify-between border-b border-slate-100 p-4">
              <h2 className="font-semibold">Employee details</h2>
              {admin && (
                <Link href={`/staff/${person.id}/edit`} className="text-sm font-medium text-brand hover:underline">
                  Edit
                </Link>
              )}
            </div>
            <dl className="grid grid-cols-[minmax(0,9rem)_1fr] gap-x-4 gap-y-2.5 p-4 text-sm">
              {details.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-slate-500">{label}</dt>
                  <dd className="min-w-0">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="grid grid-cols-3 border-t border-slate-100 text-center">
              <div className="p-3">
                <p className="font-semibold">{timeSince(person.joinedOn, day)}</p>
                <p className="text-xs text-slate-500">
                  Since {formatDay(`${person.joinedOn} 00:00:00`)}, {person.joinedOn.slice(0, 4)}
                </p>
              </div>
              <div className="border-x border-slate-100 p-3">
                <p className="font-semibold time">{formatHours(worked.hours)}</p>
                <p className="text-xs text-slate-500">Hours worked</p>
              </div>
              <div className="p-3">
                <p className="font-semibold time">{worked.shifts}</p>
                <p className="text-xs text-slate-500">Shifts worked</p>
              </div>
            </div>
          </section>

          {/* Private staff notes (Jake, 2026-11-20): schedulers and administrators only; employees never see them. */}
          {(admin || features().staffContact) && (
            <section className="card p-4">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">Notes</h2>
                <p className="text-xs text-slate-500">Only full-time staff and administrators see these.</p>
              </div>
              <StaffNoteBox personId={person.id} name={person.name} body={note?.body ?? ""} rows={3} />
              {note?.updatedByName && (
                <p className="mt-1 text-xs text-slate-500">
                  Last saved by {note.updatedByName}, {formatDay(note.updatedAt)}
                </p>
              )}
            </section>
          )}

          {admin && person.approved && (
            <section className="card">
              <h2 className="border-b border-slate-100 p-4 font-semibold">Admin actions</h2>
              <dl className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-x-4 gap-y-3 p-4 text-sm">
                <dt className="text-slate-500">Account</dt>
                <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {person.active ? (
                    <span className="font-medium text-emerald-700">Enabled</span>
                  ) : (
                    <span className="font-medium text-red-700">Disabled. They can&rsquo;t sign in, be scheduled or clock in.</span>
                  )}
                  <form action={setPersonActive}>
                    <input type="hidden" name="id" value={person.id} />
                    <input type="hidden" name="active" value={String(!person.active)} />
                    {person.active ? (
                      <ConfirmButton
                        message={`Disable ${person.name}'s account? They're signed out right away, can't sign in, come off the schedule options and can't clock in. You can enable it again any time.`}
                        className="font-medium text-red-700 hover:underline"
                      >
                        Disable Account
                      </ConfirmButton>
                    ) : (
                      <button className="font-medium text-brand hover:underline">Enable Account</button>
                    )}
                  </form>
                  {person.removedAt && (
                    <p className="mt-1 text-xs text-slate-500">
                      Deleted from staff on {formatDay(person.removedAt)}. Kept in Reports and Payroll; enable the account to bring them back.
                    </p>
                  )}
                  {!person.active && !person.removedAt && person.id !== me.id && (
                    <form action={deletePerson}>
                      <input type="hidden" name="id" value={person.id} />
                      <input type="hidden" name="from" value="profile" />
                      <ConfirmButton
                        message={deleteMessage(person.firstName, person.lastName)}
                        className="inline-flex items-center gap-1 font-medium text-red-700 hover:underline"
                      >
                        <TrashIcon />
                        Delete permanently
                      </ConfirmButton>
                    </form>
                  )}
                </dd>
                <dt className="text-slate-500">My schedule link</dt>
                <dd className="min-w-0">
                  <details>
                    <summary className="cursor-pointer font-medium text-brand">Show link</summary>
                    <p className="mt-2 mb-2 text-slate-600">
                      Send this to {person.firstName}. When they open it, their shifts get an eye so you know they have seen them.
                    </p>
                    <code className="block rounded-lg bg-slate-100 px-3 py-2 text-xs break-all select-all">{`${origin}/my/${person.scheduleToken}`}</code>
                    <form action={resetScheduleLink} className="mt-3">
                      <input type="hidden" name="id" value={person.id} />
                      <ConfirmButton
                        message={`Give ${person.firstName} a new link? The old My schedule link stops working right away, so send them the new one. Their calendar link isn't changed.`}
                        className="font-medium text-red-700 hover:underline"
                      >
                        Reset link
                      </ConfirmButton>
                      <span className="ml-2 text-xs text-slate-500">If it was shared with someone else.</span>
                    </form>
                  </details>
                </dd>
                {calToken && (
                  <>
                    <dt className="text-slate-500">Calendar feed</dt>
                    <dd className="min-w-0">
                      <details>
                        <summary className="cursor-pointer font-medium text-brand">Show calendar link</summary>
                        <div className="mt-2">
                          <CalendarFeedCard feedUrl={`${origin}${calendarFeedPath(calToken)}`} person={person} />
                        </div>
                      </details>
                    </dd>
                  </>
                )}
                <TwoStepAdminRow person={person} isMe={person.id === me.id} on={twoStepOn} />
              </dl>
            </section>
          )}

          {admin && person.approved && scope && (
            <section className="card" id="permissions">
              <div className="border-b border-slate-100 p-4">
                <h2 className="font-semibold">Role and scheduling</h2>
                <p className="text-xs text-slate-500">Make them Full-Time Staff, then check the show types they can schedule.</p>
              </div>
              <PermissionForm
                person={{ ...person, role: person.role, showTypeIds: scope.showTypeIds, positionIds: scope.positionIds }}
                roles={roles}
                isMe={person.id === me.id}
                showTypes={data.levels.map((t) => ({ id: t.id, name: t.name, color: t.color }))}
                positions={data.positionRows.map((p) => ({ id: p.id, name: p.name }))}
                withAccount={false}
              />
            </section>
          )}

          <AssignmentsSection person={person} data={data} editable={admin} />
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-2">
          {admin && <PscRateSection person={person} editable={false} />}
          {features().hourLimits && <HourLimitSection personId={person.id} data={data} editable={admin} />}
          {(certTypes.length > 0 || certs.length > 0) && (
            <PersonCertifications
              personId={person.id}
              rows={certs}
              types={certTypes.map(({ id, name, validMonths }) => ({ id, name, validMonths }))}
              missing={missingCerts}
              day={day}
              editable={admin}
            />
          )}
          {(earned.length > 0 || admin) && (
            <section id="achievements" className="card scroll-mt-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 p-4">
                <h2 className="font-semibold">Achievements</h2>
                {admin && (
                  <GiveAchievementButton
                    achievements={allAchievements.filter((a) => a.active).map((a) => ({ id: a.id, name: `${a.badge} ${a.name}` }))}
                    personId={person.id}
                    label="Give"
                    className="rounded-md px-2 py-1 text-sm font-medium text-brand hover:bg-slate-100"
                  />
                )}
              </div>
              <div className="p-4">
                {earned.length ? <Badges rows={earned} removable={admin} /> : <p className="text-sm text-slate-500">None yet.</p>}
              </div>
            </section>
          )}
          <ShiftSections data={data} day={day} scheduleHref={`/schedule?view=list&person=${person.id}`} showPay={pay} />
          <WorkHistorySection rows={pastWork} importHref={admin ? `/staff/import-history?person=${person.id}` : undefined} />

          <section className="card">
            <h2 className="border-b border-slate-100 p-4 font-semibold">Unavailable dates</h2>
            <form action={addUnavailable} className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
              <input type="hidden" name="personId" value={person.id} />
              <input type="date" name="day" required min={day} className="input w-auto" aria-label="Date" />
              <input name="reason" placeholder="Reason (optional)" className="input w-auto min-w-0 flex-1" aria-label="Reason" />
              <button className="btn-secondary">Add</button>
            </form>
            <div className="p-4">
              {futureOff.length ? (
                <ul className="space-y-2 text-sm">
                  {futureOff.map((u) => (
                    <li key={u.id} className="flex items-center justify-between gap-2">
                      <span>
                        {formatDay(`${u.day} 00:00:00`)}
                        {u.reason && <span className="text-slate-500"> · {u.reason}</span>}
                      </span>
                      {/* Leave days are freed by taking back the leave, on the Leave tab. */}
                      {u.leaveRequestId == null ? (
                        <form action={removeUnavailable}>
                          <input type="hidden" name="id" value={u.id} />
                          <button className="-my-1 py-1 text-xs text-slate-500 hover:text-red-600">Remove</button>
                        </form>
                      ) : (
                        <span className="text-xs text-slate-500">Approved leave</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>Available every day.</Empty>
              )}
            </div>
          </section>

          {admin && (
            <section className="card">
              <h2 className="border-b border-slate-100 p-4 font-semibold">History</h2>
              <ActivityList entries={history} empty="No changes recorded yet." />
            </section>
          )}
        </div>
      </div>
    </>
  );
}
