import { notFound } from "next/navigation";
import { Avatar, ShowTypeChip, StatusBadge } from "@/components/ui";
import { getPhoto, listShowTypes, markShiftsSeen, personByScheduleToken, upcomingShiftsFor } from "@/lib/data";
import { formatDay, formatTime, nowLocal, today } from "@/lib/time";

export const metadata = { title: "My schedule", robots: { index: false } };

/**
 * A crew member's own upcoming shifts, reached by their private link. Opening
 * it marks those shifts as seen, which puts the eye on them for the scheduler.
 */
export default async function MySchedulePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const person = await personByScheduleToken(token);
  if (!person) notFound();

  const day = today();
  await markShiftsSeen(person.id, day, nowLocal());
  const [shifts, showTypes, photo] = await Promise.all([upcomingShiftsFor(person.id, day), listShowTypes(), getPhoto(person.id)]);
  const typeById = new Map(showTypes.map((t) => [t.id, t]));

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-6 flex items-center gap-3">
        <Avatar person={{ ...person, photoVersion: photo?.updatedAt ?? null }} size={48} />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My schedule</h1>
          <p className="text-sm text-slate-500">{person.name}</p>
        </div>
      </div>

      {shifts.length === 0 ? (
        <div className="card p-6 text-center text-slate-500">You have no upcoming shifts.</div>
      ) : (
        <ul className="space-y-3">
          {shifts.map((s) => (
            <li key={s.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-brand">{formatDay(s.startsAt)}</p>
                  <p className="text-lg font-medium">{s.title}</p>
                  <p className="text-sm text-slate-600">
                    {s.positionName} · {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
                    {s.venue && ` · ${s.venue}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <ShowTypeChip showType={typeById.get(s.showTypeId ?? -1)} />
                  <StatusBadge status={s.status} />
                </div>
              </div>
              {s.notes && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm whitespace-pre-line text-slate-700">{s.notes}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-center text-xs text-slate-400">Keep this link private. It shows your schedule without signing in.</p>
    </div>
  );
}
