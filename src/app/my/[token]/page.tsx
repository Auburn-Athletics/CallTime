import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Avatar, ShowTypeChip } from "@/components/ui";
import { ClockCard } from "@/components/clock-card";
import { features } from "@/lib/features";
import { LocationWatcher } from "@/components/location-watcher";
import { OfflineSaver } from "@/components/offline-saver";
import { autoClockOutOn } from "@/lib/settings";
import { viewer } from "@/lib/permissions";
import { OpenShifts } from "@/components/open-shifts";
import { Polls } from "@/components/polls";
import { pollsFor } from "@/lib/polls";
import { RequestLeave } from "@/components/leave-request";
import { ReleaseShift } from "@/components/release-shift";
import { SwapRequests, SwapShift } from "@/components/swap-shift";
import { swapItemsFor } from "@/lib/swaps";
import { CrewList } from "@/components/crew-list";
import { MatchupPreview } from "@/components/matchup-preview";
import { ShiftDetails } from "@/components/shift-details";
import { gameShiftDetails, listShiftDetailTemplates, shiftDetailsFor } from "@/lib/shift-details";
import { sportOf } from "@/lib/matchup-sports";
import {
  getPhoto,
  listLeave,
  listShowTypes,
  markShiftsSeen,
  clockState,
  notificationsFor,
  openShiftsFor,
  personByScheduleToken,
  upcomingShiftsFor,
} from "@/lib/data";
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
  const [shifts, showTypes, photo, notes, detailTemplates] = await Promise.all([
    upcomingShiftsFor(person.id, day, { publishedOnly: true }),
    listShowTypes(),
    getPhoto(person.id),
    notificationsFor(person.id, 1),
    listShiftDetailTemplates(),
  ]);
  const ownDetails = await gameShiftDetails(shifts.map((s) => s.eventId));
  const detailsOf = (s: (typeof shifts)[number]) => shiftDetailsFor(detailTemplates, s, ownDetails.get(s.eventId));
  const [clock, leave, offers, swaps, polls] = await Promise.all([
    clockState(person.id, nowLocal()),
    listLeave({ personId: person.id }),
    openShiftsFor(person.id, nowLocal()),
    swapItemsFor(person.id),
    // Voting only here; administrators manage polls from the Dashboard.
    person.active ? pollsFor(person.id, "employee") : [],
  ]);
  const myLeave = leave.filter((l) => l.endDay >= day);
  const typeById = new Map(showTypes.map((t) => [t.id, t]));
  const now = nowLocal();
  const feed = `${(await headers()).get("host")}/my/${token}/calendar.ics`;

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-6 flex items-center gap-3">
        <Avatar person={{ ...person, photoVersion: photo?.updatedAt ?? null }} size={48} />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My schedule</h1>
          <p className="text-sm text-slate-500">{person.name}</p>
        </div>
        {features().availability && (
          <Link href={`/my/${token}/availability`} className="btn-secondary ml-auto">
            My availability
          </Link>
        )}
      </div>

      {/* Signed in, the layout already saves the offline call sheet; a My schedule link alone saves its own. */}
      {(await viewer())?.id !== person.id && <OfflineSaver token={token} />}
      {features().clockIn && <ClockCard state={clock} token={token} />}
      {/* Signed in as this person, the layout already watches; a My schedule link alone needs its own. */}
      {features().clockIn && (await viewer())?.id !== person.id && (await autoClockOutOn()) && (
        <LocationWatcher token={token} active={!!clock.open} />
      )}
      <OpenShifts offers={offers} token={token} />
      <SwapRequests items={swaps} token={token} />
      <Polls polls={polls} now={now} token={token} />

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
                </div>
              </div>
              {s.notes && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm whitespace-pre-line text-slate-700">{s.notes}</p>}
              {s.startsAt > now ? (
                <ReleaseShift
                  shiftId={s.id}
                  released={!!s.releasedAt}
                  token={token}
                  label={`${s.title} · ${s.positionName}`}
                  extra={
                    <>
                      {!s.releasedAt && (
                        <SwapShift shiftId={s.id} token={token} label={`${s.title} · ${s.positionName} · ${formatDay(s.startsAt)}`} />
                      )}
                      <CrewList shiftId={s.id} token={token} label={s.title} />
                      {features().matchup && sportOf(s) && <MatchupPreview shiftId={s.id} token={token} label={s.title} />}
                      {detailsOf(s) && <ShiftDetails details={detailsOf(s)!} label={s.title} />}
                    </>
                  }
                />
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <CrewList shiftId={s.id} token={token} label={s.title} />
                  {features().matchup && sportOf(s) && <MatchupPreview shiftId={s.id} token={token} label={s.title} />}
                  {detailsOf(s) && <ShiftDetails details={detailsOf(s)!} label={s.title} />}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {features().leave && (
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
      )}

      <section className="card mt-8 p-4">
        <h2 className="font-semibold">Add your shifts to your calendar</h2>
        <p className="mt-1 text-sm text-slate-600">
          Subscribe once and your published shifts show up in your phone&apos;s calendar, and stay up to date when they change.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={`webcal://${feed}`} className="btn-secondary">
            Apple or Outlook Calendar
          </a>
          <a
            href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(`webcal://${feed}`)}`}
            target="_blank"
            rel="noreferrer"
            className="btn-secondary"
          >
            Google Calendar
          </a>
        </div>
      </section>

      <p className="mt-6 text-center text-xs text-slate-500">Keep this link private. It shows your schedule without signing in.</p>
    </div>
  );
}
