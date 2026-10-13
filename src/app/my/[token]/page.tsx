import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, ShowTypeChip, StatusBadge } from "@/components/ui";
import { clockFromMySchedule } from "@/app/actions";
import { RequestLeave } from "@/components/leave-request";
import { getPhoto, listLeave, listShowTypes, markShiftsSeen, notificationsFor, openPunch, personByScheduleToken, upcomingShiftsFor } from "@/lib/data";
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
  const [shifts, showTypes, photo, notes] = await Promise.all([
    upcomingShiftsFor(person.id, day, { publishedOnly: true }),
    listShowTypes(),
    getPhoto(person.id),
    notificationsFor(person.id, 1),
  ]);
  const [punch, leave] = await Promise.all([openPunch(person.id), listLeave({ personId: person.id })]);
  const myLeave = leave.filter((l) => l.endDay >= day);
  const typeById = new Map(showTypes.map((t) => [t.id, t]));

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-6 flex items-center gap-3">
        <Avatar person={{ ...person, photoVersion: photo?.updatedAt ?? null }} size={48} />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My schedule</h1>
          <p className="text-sm text-slate-500">{person.name}</p>
        </div>
        <Link href={`/my/${token}/availability`} className="btn-secondary ml-auto">
          My availability
        </Link>
      </div>

      <form action={clockFromMySchedule} className="card mb-4 flex items-center justify-between gap-3 p-4">
        <input type="hidden" name="token" value={token} />
        <div className="text-sm">
          <p className="font-semibold">{punch ? "You're on the clock" : "Not clocked in"}</p>
          {punch && <p className="text-slate-500">Since {formatTime(punch.clockIn)}</p>}
        </div>
        <button className={punch ? "btn-secondary" : "btn-primary"}>{punch ? "Clock out" : "Clock in"}</button>
      </form>

      {notes[0] && (
        <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900" role="status">
          <p className="mb-1 font-semibold">{notes[0].message.split("\n")[0]}</p>
          <ul className="list-disc space-y-0.5 pl-5">
            {notes[0].message
              .split("\n")
              .slice(1)
              .map((line, i) => (
                <li key={i}>{line}</li>
              ))}
          </ul>
        </div>
      )}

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
      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">My leave</h2>
          <RequestLeave person={{ id: person.id, name: person.name }} token={token} today={day} />
        </div>
        {myLeave.length ? (
          <ul className="card divide-y divide-slate-100">
            {myLeave.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 p-4 text-sm">
                <span>
                  {formatDay(`${l.startDay} 00:00:00`)}
                  {l.endDay !== l.startDay && ` – ${formatDay(`${l.endDay} 00:00:00`)}`}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
                    l.status === "approved"
                      ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                      : l.status === "denied"
                        ? "bg-red-50 text-red-700 ring-red-200"
                        : "bg-amber-50 text-amber-800 ring-amber-200"
                  }`}
                >
                  {{ pending: "Waiting for approval", approved: "Approved", denied: "Denied" }[l.status]}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No leave requested.</p>
        )}
      </section>

      <p className="mt-6 text-center text-xs text-slate-400">Keep this link private. It shows your schedule without signing in.</p>
    </div>
  );
}
