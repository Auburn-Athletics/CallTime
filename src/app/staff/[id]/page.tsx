import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { addUnavailable, approvePerson, rejectPerson, removeUnavailable, setPersonActive } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { Avatar, Empty, PERSON_TYPE_LABEL, SeenEye, StatusBadge } from "@/components/ui";
import { getPerson, hoursWorked, listPositions, listShowTypesWithPositions, recentShiftsFor, upcomingShiftsFor } from "@/lib/data";
import { graduationLabel } from "@/lib/staff-list";
import { money } from "@/lib/money";
import { payBasis, payFor, paysNothing, personRate, startingHourly, rateLabel, ratesOf, type Rate } from "@/lib/pay";
import { addDays, formatDay, formatTime, hoursBetween, timeSince, today, toDate } from "@/lib/time";
import { PositionAssignments } from "./position-assignments";
import { isAdmin, requirePage, ROLE_LABEL } from "@/lib/permissions";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type ShiftLine = {
  id: number;
  eventId: number;
  title: string;
  positionId: number;
  positionName: string;
  startsAt: string;
  endsAt: string;
  showTypeId: number | null;
};

/** One shift as a date block, the time window, the game and position, and what it pays. */
function ShiftItem({
  s,
  rateOf,
  aside,
}: {
  s: ShiftLine;
  rateOf: (positionId: number, showTypeId: number | null) => Rate | null;
  aside?: React.ReactNode;
}) {
  const d = toDate(s.startsAt);
  const rate = rateOf(s.positionId, s.showTypeId);
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <div className="w-10 shrink-0 border-r border-slate-200 pr-3 text-center leading-tight">
        <p className="text-xs font-semibold text-slate-500">{MONTHS[d.getUTCMonth()]}</p>
        <p className="text-lg tabular-nums">{d.getUTCDate()}</p>
      </div>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium tabular-nums">
          {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
        </p>
        <p className="truncate text-slate-600">
          <Link href={`/events/${s.eventId}`} className="hover:underline">
            {s.title}
          </Link>{" "}
          · {s.positionName}
        </p>
        {rate != null && (
          <p className="text-xs text-slate-500 tabular-nums">
            {rateLabel(rate)} · {money(payFor(rate, hoursBetween(s.startsAt, s.endsAt)))}
          </p>
        )}
      </div>
      {aside && <div className="flex shrink-0 items-center gap-2">{aside}</div>}
    </li>
  );
}

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = isAdmin(await requirePage("scheduler"));
  const { id } = await params;
  const person = await getPerson(Number(id));
  if (!person) notFound();
  const day = today();
  const [positions, showTypes, upcoming, recent, worked] = await Promise.all([
    listPositions(),
    listShowTypesWithPositions(),
    upcomingShiftsFor(person.id, day),
    recentShiftsFor(person.id, day),
    hoursWorked(person.id, addDays(day, 1)),
  ]);
  const futureOff = person.unavailable.filter((u) => u.day >= day);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;

  // The rate they're paid for a position in a show type (Linear or Football per game, else hourly): their own, else the position's.
  // Full-time staff are paid $0.
  const ownRate = new Map(person.positionRates.map((r) => [r.positionId, r]));
  const rateOf = (positionId: number, showTypeId: number | null) =>
    personRate(
      person.type,
      showTypes.find((t) => t.id === showTypeId)?.name,
      ownRate.get(positionId),
      positions.find((p) => p.id === positionId),
    );

  // A position's starting rates for this person; an hourly-only one starts at the student or TES rate.
  const assignmentRates = (x: (typeof positions)[number] | undefined) =>
    x?.hourlyOnly
      ? { hourlyOnly: true, rates: { hourly: startingHourly(x, person.type), vb: null, linear: null, football: null } }
      : { rates: ratesOf(x) };

  // Show types with their positions; positions no show type uses go last.
  const inAType = new Set(showTypes.flatMap((t) => t.positions.map((p) => p.positionId)));
  const groups = [
    ...showTypes.map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      basis: payBasis(t.name),
      positions: t.positions.map((p) => {
        const x = positions.find((x) => x.id === p.positionId);
        return { id: p.positionId, name: p.positionName, ...assignmentRates(x) };
      }),
    })),
    ...(positions.some((p) => !inAType.has(p.id))
      ? [
          {
            id: null,
            name: "Other positions",
            color: null,
            basis: "hourly" as const,
            positions: positions.filter((p) => !inAType.has(p.id)).map((p) => ({ id: p.id, name: p.name, ...assignmentRates(p) })),
          },
        ]
      : []),
  ];

  const details: [string, React.ReactNode][] = [
    ["Full name", `${person.lastName}, ${person.firstName}`],
    ["Employee status", PERSON_TYPE_LABEL[person.type]],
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
    [
      "Email",
      <a key="email" href={`mailto:${person.email}`} className="break-all hover:underline">
        {person.email}
      </a>,
    ],
    ...(person.type === "student" ? [["Expected graduation", graduationLabel(person.graduationDate) || "—"] as [string, string]] : []),
    ...(person.bannerId ? [["Banner ID", person.bannerId] as [string, string]] : []),
  ];

  return (
    <>
      <Link href="/staff" className="mb-3 inline-block text-sm text-brand hover:underline">
        ‹ Staff
      </Link>

      <header className="mb-6 overflow-hidden rounded-2xl bg-brand text-white shadow-sm">
        <div className="flex flex-wrap items-center gap-4 p-5">
          <div className="rounded-full ring-4 ring-white/20">
            <Avatar person={person} size={72} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              {person.lastName}, {person.firstName}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-white/80">
              {PERSON_TYPE_LABEL[person.type]}
              {!person.active && <span className="rounded-full bg-red-500/90 px-2 py-0.5 text-xs font-medium text-white">Account disabled</span>}
              {!person.approved && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-medium text-amber-950">Needs approval</span>}
            </p>
          </div>
        </div>
        <nav className="flex flex-wrap gap-1 bg-black/15 px-3 text-sm" aria-label="Profile">
          <span className="border-b-2 border-white px-3 py-2 font-medium" aria-current="page">
            Overview
          </span>
          {admin && (
            <Link href={`/staff/${person.id}/edit`} className="border-b-2 border-transparent px-3 py-2 text-white/80 hover:text-white">
              Edit details
            </Link>
          )}
          <Link href={`/schedule?view=list&person=${person.id}`} className="border-b-2 border-transparent px-3 py-2 text-white/80 hover:text-white">
            View schedule
          </Link>
        </nav>
      </header>

      {admin && !person.approved && (
        <div className="card mb-6 border-amber-200 bg-amber-50 p-4">
          <p className="font-medium text-amber-900">New profile waiting for approval</p>
          <p className="mt-1 text-sm text-amber-800">
            Pick their show types and positions below and save, then approve them to make them schedulable.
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
                <p className="text-xs text-slate-500">Since {formatDay(`${person.joinedOn} 00:00:00`)}</p>
              </div>
              <div className="border-x border-slate-100 p-3">
                <p className="font-semibold tabular-nums">{worked.hours.toFixed(1)}</p>
                <p className="text-xs text-slate-500">Hours worked</p>
              </div>
              <div className="p-3">
                <p className="font-semibold tabular-nums">{worked.shifts}</p>
                <p className="text-xs text-slate-500">Shifts worked</p>
              </div>
            </div>
          </section>

          {admin && person.approved && (
            <section className="card">
              <h2 className="border-b border-slate-100 p-4 font-semibold">Admin actions</h2>
              <dl className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-x-4 gap-y-3 p-4 text-sm">
                <dt className="text-slate-500">Account</dt>
                <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {person.active ? (
                    <span className="font-medium text-emerald-700">Enabled</span>
                  ) : (
                    <span className="font-medium text-red-700">Disabled. They can&rsquo;t be scheduled or clock in.</span>
                  )}
                  <form action={setPersonActive}>
                    <input type="hidden" name="id" value={person.id} />
                    <input type="hidden" name="active" value={String(!person.active)} />
                    {person.active ? (
                      <ConfirmButton
                        message={`Disable ${person.name}'s account? They come off the schedule options and can't clock in. You can enable it again any time.`}
                        className="font-medium text-red-700 hover:underline"
                      >
                        Disable it
                      </ConfirmButton>
                    ) : (
                      <button className="font-medium text-brand hover:underline">Enable it</button>
                    )}
                  </form>
                </dd>
                <dt className="text-slate-500">Permissions</dt>
                <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">{ROLE_LABEL[person.role]}</span>
                  <Link href="/admin#permissions" className="font-medium text-brand hover:underline">
                    Change in Admin settings
                  </Link>
                </dd>
                <dt className="text-slate-500">My schedule link</dt>
                <dd className="min-w-0">
                  <details>
                    <summary className="cursor-pointer font-medium text-brand">Show link</summary>
                    <p className="mt-2 mb-2 text-slate-600">
                      Send this to {person.firstName}. When they open it, their shifts get an eye so you know they have seen them.
                    </p>
                    <code className="block rounded-lg bg-slate-100 px-3 py-2 text-xs break-all select-all">{`${origin}/my/${person.scheduleToken}`}</code>
                  </details>
                </dd>
              </dl>
            </section>
          )}

          <section className="card">
            <h2 className="border-b border-slate-100 p-4 font-semibold">
              Position assignments <span className="font-normal text-slate-400">({person.positionRates.length})</span>
            </h2>
            {paysNothing(person.type) && (
              <p className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-600">
                Full-time staff are paid $0 for shifts, whatever the rates below.
              </p>
            )}
            <PositionAssignments
              readOnly={!admin}
              personId={person.id}
              groups={groups}
              showTypeIds={person.showTypeIds}
              rates={person.positionRates.map((r) => ({ positionId: r.positionId, rates: ratesOf(r) }))}
            />
          </section>
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-2">
          <section className="card">
            <div className="flex items-center justify-between border-b border-slate-100 p-4">
              <h2 className="font-semibold">Upcoming shifts</h2>
              <Link href={`/schedule?view=list&person=${person.id}`} className="text-sm font-medium text-brand hover:underline">
                View schedule
              </Link>
            </div>
            {upcoming.length ? (
              <ul className="divide-y divide-slate-100">
                {upcoming.map((s) => (
                  <ShiftItem
                    key={s.id}
                    s={s}
                    rateOf={rateOf}
                    aside={
                      <>
                        {s.startsAt.startsWith(day) && (
                          <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-medium text-white">Today</span>
                        )}
                        <SeenEye seenAt={s.seenAt} />
                        <StatusBadge status={s.status} />
                      </>
                    }
                  />
                ))}
              </ul>
            ) : (
              <p className="p-4 text-sm text-slate-500">No upcoming shifts.</p>
            )}
          </section>

          <section className="card">
            <h2 className="border-b border-slate-100 p-4 font-semibold">Recent shifts</h2>
            {recent.length ? (
              <ul className="divide-y divide-slate-100">
                {recent.map((s) => (
                  <ShiftItem key={s.id} s={s} rateOf={rateOf} />
                ))}
              </ul>
            ) : (
              <p className="p-4 text-sm text-slate-500">No shifts yet.</p>
            )}
          </section>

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
