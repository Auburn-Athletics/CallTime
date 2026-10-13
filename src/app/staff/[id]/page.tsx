import Link from "next/link";
import { notFound } from "next/navigation";
import { addUnavailable, approvePerson, rejectPerson, removeUnavailable, setPersonActive, updatePerson } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { ProfileFields, QualificationFields } from "@/components/person-form";
import { headers } from "next/headers";
import { Avatar, Empty, PERSON_TYPE_LABEL, SeenEye, StatusBadge } from "@/components/ui";
import { getPerson, hoursWorked, listPositions, listShowTypes, upcomingShiftsFor } from "@/lib/data";
import { PersonRateForm } from "@/app/payroll/time-card/rate-form";
import { money, rateInput } from "@/lib/money";
import { addDays, formatDay, formatTime, timeSince, today } from "@/lib/time";

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const person = await getPerson(Number(id));
  if (!person) notFound();
  const day = today();
  const [positions, showTypes, upcoming, worked] = await Promise.all([
    listPositions(),
    listShowTypes(),
    upcomingShiftsFor(person.id, day),
    hoursWorked(person.id, addDays(day, 1)),
  ]);
  const futureOff = person.unavailable.filter((u) => u.day >= day);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar person={person} size={64} />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{person.name}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {[
                PERSON_TYPE_LABEL[person.type],
                person.bannerId && `Banner ${person.bannerId}`,
                person.employeeId && `Employee ${person.employeeId}`,
                !person.active && "Inactive",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
        {person.approved && (
          <form action={setPersonActive}>
            <input type="hidden" name="id" value={person.id} />
            <input type="hidden" name="active" value={String(!person.active)} />
            <button className="btn-secondary">{person.active ? "Mark inactive" : "Reactivate"}</button>
          </form>
        )}
      </div>

      <div className="mb-6 grid grid-cols-3 gap-3">
        <div className="card p-4">
          <p className="text-lg font-semibold">{timeSince(person.joinedOn, day)}</p>
          <p className="text-xs text-slate-500">In the department since {formatDay(`${person.joinedOn} 00:00:00`)}</p>
        </div>
        <div className="card p-4">
          <p className="text-lg font-semibold tabular-nums">{worked.hours.toFixed(1)}</p>
          <p className="text-xs text-slate-500">Hours worked</p>
        </div>
        <div className="card p-4">
          <p className="text-lg font-semibold tabular-nums">{worked.shifts}</p>
          <p className="text-xs text-slate-500">Shifts worked</p>
        </div>
      </div>

      {!person.approved && (
        <div className="card mb-6 border-amber-200 bg-amber-50 p-4">
          <p className="font-medium text-amber-900">New profile waiting for approval</p>
          <p className="mt-1 text-sm text-amber-800">
            Set their positions and approved show types below and save, then approve them to make them schedulable.
          </p>
          <div className="mt-3 flex gap-2">
            <form action={approvePerson}>
              <input type="hidden" name="id" value={person.id} />
              <button className="btn-primary">Approve</button>
            </form>
            <form action={rejectPerson}>
              <input type="hidden" name="id" value={person.id} />
              <ConfirmButton message={`Delete ${person.name}'s profile?`} className="btn-danger">
                Delete profile
              </ConfirmButton>
            </form>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <section className="card">
            <h2 className="border-b border-slate-100 p-4 font-semibold">Upcoming shifts</h2>
            {upcoming.length ? (
              <ul className="divide-y divide-slate-100">
                {upcoming.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 p-4 text-sm">
                    <div>
                      <Link href={`/events/${s.eventId}`} className="font-medium hover:underline">
                        {s.title}
                      </Link>
                      <p className="text-slate-500">
                        {s.positionName} · {formatDay(s.startsAt)} · {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
                      </p>
                    </div>
                    <span className="flex items-center gap-2 text-slate-500">
                      <SeenEye seenAt={s.seenAt} />
                      <StatusBadge status={s.status} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="p-4 text-sm text-slate-500">No upcoming shifts.</p>
            )}
            {person.approved && (
              <details className="border-t border-slate-100 p-4 text-sm">
                <summary className="cursor-pointer font-medium text-brand">My schedule link</summary>
                <p className="mt-2 mb-2 text-slate-600">
                  Send this to {person.firstName}. When they open it, their shifts get an eye so you know they have seen them.
                </p>
                <code className="block rounded-lg bg-slate-100 px-3 py-2 break-all select-all">{`${origin}/my/${person.scheduleToken}`}</code>
              </details>
            )}
          </section>

          <form action={updatePerson} className="card space-y-6 p-5">
            <h2 className="font-semibold">Profile</h2>
            <input type="hidden" name="id" value={person.id} />
            <ProfileFields
              person={person}
              photoUrl={person.photoVersion ? `/people/${person.id}/photo?v=${encodeURIComponent(person.photoVersion)}` : null}
            />
            <hr className="border-slate-100" />
            <QualificationFields
              positions={positions}
              showTypes={showTypes}
              positionIds={person.positionIds}
              showTypeIds={person.showTypeIds}
              notes={person.notes}
              joinedOn={person.joinedOn}
            />
            <button className="btn-primary">Save</button>
          </form>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <section className="card">
            <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 p-4">
              <h2 className="font-semibold">Pay rates</h2>
              <Link href="/payroll/time-card" className="text-xs font-medium text-brand hover:underline">
                Time card
              </Link>
            </div>
            {person.positionRates.length ? (
              <ul className="divide-y divide-slate-100">
                {person.positionRates.map((r) => {
                  const position = positions.find((p) => p.id === r.positionId);
                  if (!position) return null;
                  return (
                    <li key={r.positionId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="font-medium">{position.name}</span>
                        {position.hourlyRateCents != null && position.hourlyRateCents !== r.rateCents && (
                          <span className="block text-xs text-slate-500">Position rate {money(position.hourlyRateCents)}</span>
                        )}
                      </span>
                      <PersonRateForm
                        personId={person.id}
                        positionId={r.positionId}
                        label={`${position.name} hourly rate for ${person.name}`}
                        rate={rateInput(r.rateCents)}
                      />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="p-4 text-sm text-slate-500">Approve {person.firstName} for positions under Profile to give them pay rates.</p>
            )}
          </section>

          <section className="card h-fit">
            <h2 className="border-b border-slate-100 p-4 font-semibold">Unavailable dates</h2>
            <form action={addUnavailable} className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
              <input type="hidden" name="personId" value={person.id} />
              <input type="date" name="day" required min={day} className="input w-auto" aria-label="Date" />
              <input name="reason" placeholder="Reason (optional)" className="input w-auto flex-1" aria-label="Reason" />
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
                      <form action={removeUnavailable}>
                        <input type="hidden" name="id" value={u.id} />
                        <button className="text-xs text-slate-400 hover:text-red-600">Remove</button>
                      </form>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>Available every day.</Empty>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
