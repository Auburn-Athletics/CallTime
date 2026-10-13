import Link from "next/link";
import { notFound } from "next/navigation";
import { addShift, removeShift, updateShiftTimes } from "@/app/actions";
import { CrewPicker, type CrewHours } from "@/components/crew-picker";
import { weeklyLimits } from "@/lib/settings";
import { CoverageBar, PageHeader, SeenEye, ShowTypeChip, StatusBadge } from "@/components/ui";
import {
  coverage,
  eligibleByPosition,
  getEvent,
  listPeople,
  listPositions,
  listShowTypes,
  pickupCandidates,
  type PickupCandidate,
  type ShiftRow,
  weekHours,
} from "@/lib/data";
import { dayKey, formatDay, formatTime, hoursBetween, nowLocal, toInputValue } from "@/lib/time";
import { canManageGames, canSchedule, requirePage } from "@/lib/permissions";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requirePage("scheduler");
  const { id } = await params;
  const event = await getEvent(Number(id));
  if (!event) notFound();
  const [eligible, allPositions, showTypes, staff] = await Promise.all([
    eligibleByPosition(event),
    listPositions(),
    listShowTypes(),
    listPeople({ includeInactive: true }),
  ]);
  const nameOf = new Map(staff.map((p) => [p.id, p.name]));
  // Hours each available person is scheduled the week of the game, and their weekly limit, for the crew picker.
  const [week, limits] = await Promise.all([
    weekHours(
      staff.map((p) => p.id),
      dayKey(event.callTime),
    ),
    weeklyLimits(),
  ]);
  const hours: CrewHours = Object.fromEntries(staff.map((p) => [p.id, { week: week.get(p.id) ?? 0, limit: p.weeklyHourLimit ?? limits[p.type] }]));
  // Released shifts not picked up yet, with who could pick each one up and their hours left that week.
  const now = nowLocal();
  const takers = new Map<number, PickupCandidate[]>();
  for (const s of event.shifts)
    if (s.releasedAt && s.personId === s.releasedById && s.publishedAt && s.startsAt > now)
      takers.set(s.id, await pickupCandidates({ ...s, showTypeId: event.showTypeId }));
  const showType = showTypes.find((t) => t.id === event.showTypeId);
  const c = coverage(event);
  const canGame = canManageGames(viewer, event.showTypeId);
  const can = (positionId: number) => canSchedule(viewer, event.showTypeId, positionId);
  const addable = allPositions.filter((p) => can(p.id));

  // One group per position, in the order shifts come back (position order).
  const groups: { positionId: number; positionName: string; shifts: ShiftRow[] }[] = [];
  for (const s of event.shifts) {
    const g = groups.find((x) => x.positionId === s.positionId);
    if (g) g.shifts.push(s);
    else groups.push({ positionId: s.positionId, positionName: s.positionName, shifts: [s] });
  }

  return (
    <>
      <PageHeader
        title={event.title}
        subtitle={`${formatDay(event.startsAt)} · ${formatTime(event.startsAt)} – ${formatTime(event.endsAt)}${
          event.callTime !== event.startsAt ? ` · Crew call ${formatTime(event.callTime)}` : ""
        }`}
        actions={
          canGame && (
            <Link href={`/events/${event.id}/edit`} className="btn-secondary">
              Edit game
            </Link>
          )
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
        <ShowTypeChip showType={showType} />
        {event.venue && <span>{event.venue}</span>}
        {event.outlet && <span>{event.outlet}</span>}
      </div>
      {event.notes && (
        <div className="card mb-6 p-4">
          <p className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">Notes for the crew</p>
          <p className="text-sm whitespace-pre-line text-slate-700">{event.notes}</p>
        </div>
      )}

      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="font-semibold">Crew</h2>
        <p className="text-sm text-slate-500">
          {c.confirmed}/{c.total} confirmed
          {c.offered > 0 && ` · ${c.offered} awaiting reply`}
          {c.open > 0 && <span className="font-medium text-amber-700"> · {c.open} open</span>}
        </p>
      </div>
      <div className="mb-4">
        <CoverageBar confirmed={c.confirmed} offered={c.offered} total={c.total} />
      </div>

      <div className="space-y-3">
        {groups.map((g) => {
          const filled = g.shifts.filter((s) => s.personId && s.status !== "declined");
          const assignedIds = g.shifts.filter((s) => s.personId).map((s) => s.personId!);
          // Open shifts nobody has picked up yet show as one line, not one row each.
          const posted = g.shifts.filter((s) => s.pickup && !s.personId);
          const rows = g.shifts.filter((s) => !(s.pickup && !s.personId));
          return (
            <section key={g.positionId} className="card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div>
                  <h3 className="font-medium">{g.positionName}</h3>
                  <p className={`text-xs ${filled.length < rows.length ? "text-amber-700" : "text-slate-500"}`}>
                    {filled.length} of {rows.length} filled
                  </p>
                </div>
                {can(g.positionId) && (
                  <CrewPicker
                    eventId={event.id}
                    positionId={g.positionId}
                    positionName={g.positionName}
                    needed={rows.length}
                    eligible={eligible[g.positionId] ?? []}
                    assignedIds={assignedIds}
                    openCount={posted.length}
                    hours={hours}
                    shiftHours={hoursBetween(rows[0]?.startsAt ?? event.callTime, rows[0]?.endsAt ?? event.endsAt)}
                  />
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {posted.length > 0 && (
                  <li className="flex flex-wrap items-center justify-between gap-2 bg-sky-50/60 px-4 py-2 text-sm">
                    <span className="font-medium text-sky-900">
                      {posted.length} open {posted.length === 1 ? "shift" : "shifts"} for crew to pick up
                    </span>
                    <span className="text-xs text-sky-800">
                      {posted.some((s) => !s.publishedAt) ? "Crew are notified when you publish" : "Posted"}
                    </span>
                  </li>
                )}
                {rows.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                    <span className={s.personName ? "font-medium" : "text-slate-400"}>
                      {s.personName ?? "Open"}
                      {s.personId && <SeenEye seenAt={s.seenAt} className="ml-1.5 text-slate-500" />}
                      {s.releasedAt && s.personId === s.releasedById && (
                        <span className="ml-2 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-normal text-violet-800">Released</span>
                      )}
                      {s.releasedById && s.personId !== s.releasedById ? (
                        <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-normal text-sky-800">
                          Picked up from {nameOf.get(s.releasedById) ?? "a coworker"}
                        </span>
                      ) : (
                        s.pickup &&
                        s.personId && <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-normal text-sky-800">Picked up</span>
                      )}
                      {s.startsAt !== event.callTime && (
                        <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200 ring-inset">
                          Call {formatTime(s.startsAt)}
                        </span>
                      )}
                      {s.endsAt !== event.endsAt && <span className="ml-2 text-xs font-normal text-slate-500">until {formatTime(s.endsAt)}</span>}
                    </span>
                    <span className="flex items-center gap-2">
                      <StatusBadge status={s.status} />
                      {can(g.positionId) && (
                        <>
                          <details key={`${s.startsAt}-${s.endsAt}`} className="relative">
                            <summary className="cursor-pointer list-none rounded-md px-2 py-1 text-xs font-medium text-brand hover:bg-slate-100">
                              Times
                            </summary>
                            {/* A different call or end time for just this person. */}
                            <form
                              action={updateShiftTimes}
                              className="absolute right-0 z-10 mt-1 w-64 space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg"
                            >
                              <input type="hidden" name="shiftId" value={s.id} />
                              <label className="block">
                                <span className="label">Call time</span>
                                <input type="datetime-local" name="startsAt" required defaultValue={toInputValue(s.startsAt)} className="input" />
                              </label>
                              <label className="block">
                                <span className="label">End</span>
                                <input type="datetime-local" name="endsAt" required defaultValue={toInputValue(s.endsAt)} className="input" />
                              </label>
                              <button className="btn-primary w-full">Save times</button>
                              <p className="text-slate-500">Changing times puts the shift back to unpublished until you publish again.</p>
                            </form>
                          </details>
                          {!s.personId && (
                            <form action={removeShift}>
                              <input type="hidden" name="shiftId" value={s.id} />
                              <button className="btn px-2 py-1 text-xs text-slate-400 hover:text-red-600" title="Remove this open spot">
                                Remove spot
                              </button>
                            </form>
                          )}
                        </>
                      )}
                    </span>
                    {takers.has(s.id) && <Takers note={s.releaseNote} list={takers.get(s.id)!} />}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {groups.length === 0 && <p className="card p-4 text-sm text-slate-500">No positions yet. Add one below.</p>}
      </div>

      {addable.length > 0 && (
        <form action={addShift} className="mt-4 flex gap-2">
          <input type="hidden" name="eventId" value={event.id} />
          <select name="positionId" className="input max-w-xs" aria-label="Position to add" required>
            {addable.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button className="btn-secondary">Add a spot</button>
        </form>
      )}
    </>
  );
}

const hrs = (h: number) => `${Math.round(h * 10) / 10} ${h === 1 ? "hr" : "hrs"}`;

/** Under a released shift: who was told about it and can pick it up, with the hours each has left that week. */
function Takers({ note, list }: { note: string | null; list: PickupCandidate[] }) {
  return (
    <div className="w-full rounded-lg bg-violet-50/60 px-3 py-2 text-xs text-violet-900">
      {note && <p className="mb-1">Note: &ldquo;{note}&rdquo;</p>}
      {list.length ? (
        <>
          <p className="mb-1 font-medium">
            {list.length} {list.length === 1 ? "person" : "people"} can pick it up (hours left that week):
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {[...list]
              .sort((a, b) => (b.hoursLeft ?? Infinity) - (a.hoursLeft ?? Infinity) || a.name.localeCompare(b.name))
              .map((c) => (
                <li key={c.id} className="rounded-full bg-white px-2 py-0.5 ring-1 ring-violet-200">
                  {c.name} · {c.hoursLeft == null ? "no limit" : hrs(c.hoursLeft)}
                </li>
              ))}
          </ul>
        </>
      ) : (
        <p>No one qualified is free for this shift with hours left that week.</p>
      )}
    </div>
  );
}
