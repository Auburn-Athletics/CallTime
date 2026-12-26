import Link from "next/link";
import { headers } from "next/headers";
import { Avatar, ShowTypeChip } from "@/components/ui";
import { features } from "@/lib/features";
import { clocksIn } from "@/lib/employee-types";
import { rules, tooLateToRelease } from "@/lib/rules";
import { OfflineSaver } from "@/components/offline-saver";
import { viewer } from "@/lib/permissions";
import { ReleaseShift } from "@/components/release-shift";
import { SwapShift } from "@/components/swap-shift";
import { ScheduleLinkGone, SignInToChange } from "@/components/schedule-link-notice";
import { SubscribeButtons } from "@/components/calendar-feed";
import { calendarFeedPath, calendarToken } from "@/lib/calendar-feed";
import { CrewList } from "@/components/crew-list";
import { MatchupPreview } from "@/components/matchup-preview";
import { ShiftDetails } from "@/components/shift-details";
import { PositionChecklist } from "@/components/position-checklist";
import { ShowAtAGlance } from "@/components/show-at-a-glance";
import { glanceForShifts } from "@/lib/production-books";
import { checklistsForShifts } from "@/lib/checklists";
import { ShiftMore } from "@/components/shift-more";
import { gameShiftDetails, listShiftDetailTemplates, shiftDetailsFor } from "@/lib/shift-details";
import { sportOf } from "@/lib/matchup-sports";
import { getPhoto, recentShiftsFor, listShowTypes, markShiftsSeen, notificationsFor, personByScheduleToken, upcomingShiftsFor } from "@/lib/data";
import { addDays, dayKey, formatDay, formatTime, nowLocal, today } from "@/lib/time";

export const metadata = { title: "My Schedule", robots: { index: false } };

/**
 * A crew member's own upcoming shifts, reached by their private link. Opening
 * it marks those shifts as seen, which puts the eye on them for the scheduler.
 * The link only shows (security review, 2026-11-18): releasing and swapping here need them signed in, and
 * the clock, open shifts, swaps and polls are on their Dashboard.
 */
export default async function MySchedulePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const person = await personByScheduleToken(token);
  // A year old, reset, or the account turned off: say how to get the current link instead of a bare "not found".
  if (!person) return <ScheduleLinkGone />;

  const day = today();
  await markShiftsSeen(person.id, day, nowLocal());
  const [shifts, showTypes, photo, notes, detailTemplates] = await Promise.all([
    // A shift that has ended moves to Past Shifts (Nov 27 list, Jake).
    upcomingShiftsFor(person.id, day, { publishedOnly: true }).then((list) => list.filter((s) => s.endsAt > nowLocal())),
    listShowTypes(),
    getPhoto(person.id),
    notificationsFor(person.id, 1),
    listShiftDetailTemplates(),
  ]);
  const ownDetails = await gameShiftDetails(shifts.map((s) => s.eventId));
  const detailsOf = (s: (typeof shifts)[number]) => shiftDetailsFor(detailTemplates, s, ownDetails.get(s.eventId));
  // Signed in as this person, the clock, open shifts, swaps and polls are on their Dashboard, so My Schedule is
  // just the schedule (walkthrough, 2026-11-13). The link alone only shows it (security review, 2026-11-18).
  const me = await viewer();
  const signedInHere = me?.id === person.id;
  // Position Checklists (Jake, 2026-12-08): ticking needs them signed in as themselves.
  const checklists = signedInHere ? await checklistsForShifts(shifts, person.id) : new Map();
  const checklistOf = (s: (typeof shifts)[number]) =>
    checklists.get(s.id) ? (
      <PositionChecklist shiftId={s.id} data={checklists.get(s.id)!} label={`${s.title} · ${s.positionName}`} token={token} />
    ) : null;
  // Show at a Glance (Jake, 2026-12-09): like checklists, only for the person signed in as themselves.
  const glances = signedInHere ? await glanceForShifts(shifts, person.id) : new Map();
  const glanceOf = (s: (typeof shifts)[number]) => (glances.get(s.id) ? <ShowAtAGlance data={glances.get(s.id)!} label={s.title} /> : null);
  const now = nowLocal();
  // A shift only moves to Past Shifts once it's been clocked out of and approved (Dec 7 list, Jake). Until then it waits
  // under its own heading. Full-time staff and departments with the Time Clock off don't clock in, so ended is enough.
  const clocksInHere = features().clockIn && clocksIn(person.type);
  const [past, waiting] = await Promise.all([
    recentShiftsFor(person.id, now, 8, clocksInHere ? "approved" : undefined).then((l) => l.filter((s) => s.status !== "declined")),
    clocksInHere ? recentShiftsFor(person.id, now, 8, "waiting").then((l) => l.filter((s) => s.status !== "declined")) : Promise.resolve([]),
  ]);
  const typeById = new Map(showTypes.map((t) => [t.id, t]));
  // The synced calendar link (Jake, 2026-11-20), separate from this link so it doesn't expire with it.
  const h = await headers();
  const calToken = await calendarToken(person);
  const feed = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}${calToken ? calendarFeedPath(calToken) : `/my/${token}/calendar.ics`}`;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Avatar person={{ ...person, photoVersion: photo?.updatedAt ?? null }} size={48} />
        <div>
          <h1 className="page-title">My Schedule</h1>
          <p className="mt-1 text-sm text-slate-500">{person.name}</p>
        </div>
      </div>

      {/* Signed in, the layout already saves the offline call sheet; a My schedule link alone saves its own. */}
      {!signedInHere && <OfflineSaver token={token} />}
      {signedInHere ? (
        <p className="mb-4 text-sm text-slate-500">
          Clock in, open shifts, swaps and polls are on your{" "}
          <Link href="/" className="font-medium text-brand hover:underline">
            Dashboard
          </Link>
          .
        </p>
      ) : (
        <SignInToChange path={`/my/${token}`} firstName={person.firstName} someoneElse={!!me} />
      )}

      {notes[0] && !signedInHere && (
        <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900" role="status">
          <p className="mb-1 font-semibold">{notes[0].message.split("\n")[0]}</p>
          <ul className="list-disc space-y-0.5 pl-6">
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
        <>
          {/* A week strip to jump around: the next seven days, a dot under each day with a shift. */}
          <nav aria-label="Next seven days" className="mb-4 grid grid-cols-7 gap-1 sm:max-w-md">
            {Array.from({ length: 7 }, (_, i) => addDays(today(), i)).map((d) => {
              const first = shifts.find((s) => dayKey(s.startsAt) === d);
              const label = new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });
              const inner = (
                <>
                  <span className="text-xs text-slate-500">{label}</span>
                  <span className="text-base font-semibold">{Number(d.slice(8))}</span>
                  <span className={`h-1.5 w-1.5 rounded-full ${first ? "bg-accent" : "bg-transparent"}`} aria-hidden />
                </>
              );
              const cls = `flex flex-col items-center gap-0.5 rounded-xl py-2 ${d === today() ? "bg-brand-light" : ""}`;
              return first ? (
                <a
                  key={d}
                  href={`#shift-${first.id}`}
                  className={`${cls} hover:bg-slate-100`}
                  aria-label={`${label} ${Number(d.slice(8))}, has a shift`}
                >
                  {inner}
                </a>
              ) : (
                <span key={d} className={cls}>
                  {inner}
                </span>
              );
            })}
          </nav>
          <ul className="space-y-3">
            {shifts.map((s) => (
              <li key={s.id} id={`shift-${s.id}`} className="card scroll-mt-4 p-4">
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
                {signedInHere && s.startsAt > now ? (
                  <ReleaseShift
                    shiftId={s.id}
                    released={!!s.releasedAt}
                    token={token}
                    label={`${s.title} · ${s.positionName}`}
                    closedHours={!s.releasedAt && tooLateToRelease(s.startsAt, now, rules().releaseCutoff) ? rules().releaseCutoff : undefined}
                    extra={
                      <>
                        {!s.releasedAt && (
                          <SwapShift shiftId={s.id} token={token} label={`${s.title} · ${s.positionName} · ${formatDay(s.startsAt)}`} />
                        )}
                        {/* One tap, not inside More (review, 2026-11-26). */}
                        {detailsOf(s) && <ShiftDetails details={detailsOf(s)!} label={s.title} />}
                        {checklistOf(s)}
                        {glanceOf(s)}
                        <ShiftMore>
                          <CrewList shiftId={s.id} token={token} label={s.title} />
                          {features().matchup && sportOf(s) && <MatchupPreview shiftId={s.id} token={token} label={s.title} />}
                        </ShiftMore>
                      </>
                    }
                  />
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <CrewList shiftId={s.id} token={token} label={s.title} />
                    {features().matchup && sportOf(s) && <MatchupPreview shiftId={s.id} token={token} label={s.title} />}
                    {detailsOf(s) && <ShiftDetails details={detailsOf(s)!} label={s.title} />}
                    {checklistOf(s)}
                    {glanceOf(s)}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {waiting.length > 0 && (
        <section className="mt-8" aria-labelledby="waiting-title">
          <h2 id="waiting-title" className="mb-1 text-lg font-semibold">
            {/* Once every shift here is clocked out, all that's left is approval (walkthrough, Dec 7). */}
            {waiting.every((w) => w.clockedOut) ? "Waiting for Approval" : "Waiting for Clock-Out or Approval"}
          </h2>
          <p className="mb-3 text-sm text-slate-600">
            These shifts move to Past Shifts once you&rsquo;ve clocked out and an administrator has approved your time.
          </p>
          <ul className="card divide-y divide-slate-100">
            {waiting.map((s) => (
              <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-3 p-4 text-sm">
                <span className="font-medium">{s.title}</span>
                <span className="text-slate-600">
                  {formatDay(s.startsAt)} · {s.positionName} · {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
                </span>
                <span className="w-full text-xs text-slate-600">
                  {s.clockedOut
                    ? "Clocked out. Waiting for approval."
                    : s.clockedIn
                      ? "Clocked in. Waiting for you to clock out."
                      : "No clock-in yet."}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {past.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Past Shifts</h2>
          <ul className="card divide-y divide-slate-100">
            {past.map((s) => (
              <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-3 p-4 text-sm">
                <span className="font-medium">{s.title}</span>
                <span className="text-slate-600">
                  {formatDay(s.startsAt)} · {s.positionName} · {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card mt-8 p-4">
        <h2 className="font-semibold">Add your shifts to your calendar</h2>
        <p className="mt-1 text-sm text-slate-600">
          Subscribe once and your published shifts show up in your phone&apos;s calendar, and stay up to date when they change.
        </p>
        <div className="mt-3">
          <SubscribeButtons feedUrl={feed} />
        </div>
        {/* The calendar link doesn't expire (Jake, 2026-11-21); only the My schedule link does (Jake, 2026-11-26). */}
        <p className="mt-3 text-xs text-slate-500">
          {calToken
            ? "Your calendar link keeps working until you reset it on Profile. Keep it private: anyone who has it can see your shifts."
            : "Keep your calendar link private: anyone who has it can see your shifts."}
        </p>
      </section>

      {!signedInHere && (
        <p className="mt-6 text-center text-xs text-slate-500">
          Keep this page&rsquo;s link private. It shows your schedule without signing in, and works for a year; your calendar link above doesn&rsquo;t
          expire.
        </p>
      )}
    </div>
  );
}
