import Link from "next/link";
import { notFound } from "next/navigation";
import { addShift, assignShift, removeShift, setShiftStatus } from "@/app/actions";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { CoverageBar, PageHeader, ShowTypeChip, StatusBadge } from "@/components/ui";
import { candidatesFor, coverage, getEvent, listPositions, listShowTypes, type Candidate } from "@/lib/data";
import { formatDay, formatTime } from "@/lib/time";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = await getEvent(Number(id));
  if (!event) notFound();
  const [candidates, allPositions, showTypes] = await Promise.all([
    candidatesFor(event),
    listPositions(),
    listShowTypes(),
  ]);
  const showType = showTypes.find((t) => t.id === event.showTypeId);
  const c = coverage(event);

  return (
    <>
      <PageHeader
        title={event.title}
        subtitle={`${formatDay(event.callTime)} · Call ${formatTime(event.callTime)} · Air ${formatTime(event.startsAt)} – ${formatTime(event.endsAt)}`}
        actions={
          <Link href={`/events/${event.id}/edit`} className="btn-secondary">
            Edit event
          </Link>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
        <ShowTypeChip showType={showType} />
        {event.venue && <span>{event.venue}</span>}
        {event.outlet && <span>{event.outlet}</span>}
        {event.sport && <span>{event.sport}</span>}
      </div>
      {event.notes && <p className="card mb-6 p-4 text-sm whitespace-pre-line text-slate-700">{event.notes}</p>}

      <section className="card">
        <div className="border-b border-slate-100 p-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Crew</h2>
            <p className="text-sm text-slate-500">
              {c.confirmed}/{c.total} confirmed
              {c.offered > 0 && ` · ${c.offered} awaiting reply`}
              {c.open > 0 && <span className="font-medium text-amber-700"> · {c.open} open</span>}
            </p>
          </div>
          <div className="mt-2">
            <CoverageBar confirmed={c.confirmed} offered={c.offered} total={c.total} />
          </div>
        </div>

        <ul className="divide-y divide-slate-100">
          {event.shifts.map((s) => (
            <li key={s.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
              <div className="w-44 shrink-0">
                <p className="text-sm font-medium">{s.positionName}</p>
                {(s.startsAt !== event.callTime || s.endsAt !== event.endsAt) && (
                  <p className="text-xs text-slate-500">
                    {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
                  </p>
                )}
              </div>
              <form action={assignShift} className="flex-1">
                <input type="hidden" name="shiftId" value={s.id} />
                <AutoSubmitSelect name="personId" defaultValue={s.personId ?? ""} className="input" aria-label={`Assign ${s.positionName}`}>
                  <option value="">Unfilled</option>
                  <PersonOptions candidates={candidates[s.positionId] ?? []} currentId={s.personId} />
                </AutoSubmitSelect>
              </form>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={s.status} />
                {s.personId && s.status !== "confirmed" && (
                  <StatusButton shiftId={s.id} status="confirmed" label="Mark confirmed" />
                )}
                {s.personId && s.status !== "declined" && (
                  <StatusButton shiftId={s.id} status="declined" label="Declined" />
                )}
                <form action={removeShift}>
                  <input type="hidden" name="shiftId" value={s.id} />
                  <button className="btn px-2 text-slate-400 hover:text-red-600" aria-label={`Remove ${s.positionName}`} title="Remove position">
                    ✕
                  </button>
                </form>
              </div>
            </li>
          ))}
          {event.shifts.length === 0 && <li className="p-4 text-sm text-slate-500">No positions yet. Add one below.</li>}
        </ul>

        <form action={addShift} className="flex gap-2 border-t border-slate-100 p-4">
          <input type="hidden" name="eventId" value={event.id} />
          <select name="positionId" className="input max-w-xs" aria-label="Position to add" required>
            {allPositions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button className="btn-secondary">Add position</button>
        </form>
      </section>
    </>
  );
}

function StatusButton({ shiftId, status, label }: { shiftId: number; status: string; label: string }) {
  return (
    <form action={setShiftStatus}>
      <input type="hidden" name="shiftId" value={shiftId} />
      <input type="hidden" name="status" value={status} />
      <button className="btn-secondary px-2 py-1 text-xs">{label}</button>
    </form>
  );
}

function note(c: Candidate) {
  const flags = [
    !c.approved && "not approved for this show type",
    c.unavailable && "unavailable",
    c.conflict && `on ${c.conflict}`,
  ].filter(Boolean);
  return flags.length ? ` (${flags.join(", ")})` : "";
}

function PersonOptions({ candidates, currentId }: { candidates: Candidate[]; currentId: number | null }) {
  const ready = candidates.filter((c) => c.qualified && c.approved && !c.unavailable && !c.conflict);
  const flagged = candidates.filter((c) => c.qualified && (!c.approved || c.unavailable || c.conflict));
  const others = candidates.filter((c) => !c.qualified);
  return (
    <>
      {ready.length > 0 && (
        <optgroup label="Approved and free">
          {ready.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </optgroup>
      )}
      {flagged.length > 0 && (
        <optgroup label="Check before assigning">
          {flagged.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {note(c)}
            </option>
          ))}
        </optgroup>
      )}
      {others.length > 0 && (
        <optgroup label="Not listed for this position">
          {others.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {note(c)}
            </option>
          ))}
        </optgroup>
      )}
      {currentId && !candidates.some((c) => c.id === currentId) && <option value={currentId}>Inactive person</option>}
    </>
  );
}
