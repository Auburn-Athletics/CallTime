import { workedMinutes } from "@/lib/clock";
import { CountUpText } from "@/components/count-up";
import Link from "next/link";
import { clockForPerson } from "@/app/actions";
import { PunchForm } from "./punch-form";
import { LiveRefresh } from "@/components/live-refresh";
import { Avatar, Empty } from "@/components/ui";
import { clockOutsWaiting, listEvents, listPeople, punchesFor } from "@/lib/data";
import { hoursMinutesText } from "@/lib/duration";
import { lateBy, punchLabel, PunchTable } from "./punch-table";
import { addDays, formatDay, formatShortDay, formatTime, nowLocal, today } from "@/lib/time";
import { requirePagePower } from "@/lib/permissions";
import { forgotClockOut } from "@/lib/clock";
import { PersonSelect } from "@/components/person-select";
import { AttendanceActions } from "@/components/attendance";
import { clocksIn } from "@/lib/employee-types";
import { clockContext, clockStatus, shouldBeClockedIn } from "@/lib/clock-status";

export const metadata = { title: "Time Clock" };

const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * Every clock-in for a day, live: who is on the clock right now, who should
 * be and isn't, and each punch with its times (schedulers can fix them).
 */
export default async function TimeClockPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requirePagePower("timeClock");
  const { date: picked } = await searchParams;
  const now = nowLocal();
  const day = isDay(picked) ? picked! : today();
  const isToday = day === today();

  const [punches, games, people] = await Promise.all([punchesFor(day), listEvents(day, addDays(day, 1)), listPeople()]);
  const onClock = punches.filter((p) => !p.clockOut);
  const onClockIds = new Set(onClock.map((p) => p.personId));
  // The same clock-in data and status rules as the Game Day Board (src/lib/clock-status.ts).
  const ctx = clockContext(punches, new Set(people.filter((p) => !clocksIn(p.type)).map((p) => p.id)));
  // On the clock with no shift: their shift that day shows under them, not as "should be clocked in" with no button (Nov 27 list).
  const noShiftOn = new Map(onClock.filter((p) => !p.shiftId).map((p) => [p.personId, p]));
  const scheduled = games
    .flatMap((g) => g.shifts.map((s) => ({ ...s, title: g.title })))
    .filter((s) => s.personId && s.status !== "declined" && !ctx.punchOf.has(s.id))
    .map((s) => ({ ...s, state: clockStatus(s, ctx, now) }))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  // Today: crew whose shift has started with no clock-in, plus those marked No-show or Excused (so the mark can be undone).
  // Other days: every shift with no clock-in. Full-time staff don't clock in, so they're never listed (Nov 30 list).
  const missing = scheduled.filter((s) =>
    isToday ? shouldBeClockedIn(s.state, s, now) || s.state === "no_show" || s.state === "excused" : s.state !== "salaried" && s.state !== "in",
  );
  // The count the Game Day Board's Missing tile shows.
  const shouldBeIn = scheduled.filter((s) => shouldBeClockedIn(s.state, s, now)).length;
  const elsewhere = new Map(scheduled.filter((s) => noShiftOn.has(s.personId!) && (!isToday || s.startsAt <= now)).map((s) => [s.personId!, s]));
  const late = punches.filter((p) => lateBy(p) > 0).length;
  const total = punches.reduce((sum, p) => sum + workedMinutes(p, now), 0);

  // The count on the tab shows here too, with the way to them (walkthrough, 2026-11-13).
  const waiting = await clockOutsWaiting();
  const oldest = waiting.reduce((d, p) => (p.clockIn.slice(0, 10) < d ? p.clockIn.slice(0, 10) : d), day);
  return (
    <>
      {waiting.length > 0 && (
        <Link
          href={`/time-clock/manage?status=unapproved&from=${oldest}`}
          className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
        >
          <span className="tally tally-wait">
            {waiting.length} {waiting.length === 1 ? "time sheet is" : "time sheets are"} waiting for approval
            <span className="font-normal"> (all dates, oldest {formatShortDay(`${oldest} 00:00:00`)})</span>
          </span>
          <span>Review ›</span>
        </Link>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{formatDay(`${day} 00:00:00`)}</h2>
        {isToday && <LiveRefresh />}
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Link href={`/time-clock?date=${addDays(day, -1)}`} className="btn-secondary" aria-label="Previous day">
          ‹
        </Link>
        <Link href="/time-clock" className="btn-secondary">
          Today
        </Link>
        <Link href={`/time-clock?date=${addDays(day, 1)}`} className="btn-secondary" aria-label="Next day">
          ›
        </Link>
        <form action="/time-clock" className="flex items-center gap-2">
          <input type="date" name="date" defaultValue={day} className="input w-auto" aria-label="Day" />
          <button className="btn-secondary">Go</button>
        </form>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="On the Clock Now" value={onClock.length} tone="emerald" />
        <Tile label="Clock-ins" value={punches.length} />
        <Tile label="Late" value={late} tone={late ? "amber" : undefined} />
        <Tile label="Hours so far" value={hoursMinutesText(total)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="min-w-0 space-y-6 lg:col-span-3">
          <section className="card">
            <h2 className="border-b border-slate-100 p-4 font-semibold">On the Clock</h2>
            {onClock.length ? (
              <ul className="divide-y divide-slate-100">
                {onClock.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                    <Avatar person={{ id: p.personId, firstName: p.firstName, lastName: p.lastName, photoVersion: p.photoVersion }} size={36} />
                    <div className="min-w-0 flex-1">
                      <p className="tally tally-live !text-sm !font-medium !text-slate-900">
                        {p.firstName} {p.lastName}
                      </p>
                      <p className="text-slate-500">
                        {punchLabel(p)} · in at {formatTime(p.clockIn)}
                        {lateBy(p) > 0 && <span className="font-medium text-amber-700"> · {lateBy(p)} min late</span>}
                      </p>
                      {!p.shiftId && (
                        <p className="mt-0.5 text-xs font-medium text-amber-800">
                          No shift
                          {elsewhere.get(p.personId)
                            ? `, but scheduled for ${elsewhere.get(p.personId)!.title} (${elsewhere.get(p.personId)!.positionName}) at ${formatTime(elsewhere.get(p.personId)!.startsAt)}. Clock them out and back in for it, or fix the clock-in.`
                            : "."}
                        </p>
                      )}
                      {forgotClockOut(p, now) && (
                        <p className="mt-0.5 text-xs font-medium text-red-700">
                          {p.shiftEnd ? `Shift ended at ${formatTime(p.shiftEnd)}.` : "On the clock over 12 hours."} Forgot to clock out?
                        </p>
                      )}
                    </div>
                    <span className="font-semibold time text-emerald-700">{hoursMinutesText(workedMinutes(p, now))}</span>
                    <PunchForm action={clockForPerson}>
                      <input type="hidden" name="personId" value={p.personId} />
                      <input type="hidden" name="intent" value="out" />
                      <button className="btn-secondary">Clock Out</button>
                    </PunchForm>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="p-4 text-sm text-slate-500">No one is on the clock.</p>
            )}
          </section>

          <section className="card">
            <h2 className="border-b border-slate-100 p-4 font-semibold">All clock-ins</h2>
            {punches.length ? (
              <PunchTable punches={punches} day={day} now={now} />
            ) : (
              <Empty>No clock-ins {isToday ? "yet today" : "this day"}.</Empty>
            )}
          </section>
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-2">
          <section className="card">
            <h2 className="border-b border-slate-100 p-4 font-semibold">
              {isToday ? `Should be clocked in (${shouldBeIn})` : "Scheduled, no clock-in"}
            </h2>
            {missing.length ? (
              <ul className="divide-y divide-slate-100">
                {missing.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium">{s.personName}</p>
                      <p className="text-slate-500">
                        {s.title} · {s.positionName} · {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                      {isToday && !onClockIds.has(s.personId!) && !s.attendance && (
                        <PunchForm action={clockForPerson}>
                          <input type="hidden" name="personId" value={s.personId!} />
                          <input type="hidden" name="intent" value="in" />
                          <button className="btn-secondary btn-sm shrink-0">Clock In</button>
                        </PunchForm>
                      )}
                      {/* No-show or excused, once the shift has started (Jake, 2026-11-13). */}
                      {s.startsAt <= now && <AttendanceActions shiftId={s.id} attendance={s.attendance} />}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="p-4 text-sm text-slate-500">Everyone scheduled so far has clocked in.</p>
            )}
          </section>

          {isToday && (
            <section className="card p-4">
              <h2 className="mb-1 font-semibold">Clock someone in</h2>
              <p className="mb-3 text-sm text-slate-500">
                Clocks them in now. Crew clock themselves in and out from their My schedule link. For a time that already passed, use{" "}
                <Link href="/time-clock/add" className="font-medium text-brand hover:underline">
                  Add Clock Time
                </Link>
                .
              </p>
              <PunchForm action={clockForPerson} className="flex flex-wrap gap-2">
                <input type="hidden" name="intent" value="in" />
                <div className="min-w-0 flex-1">
                  <PersonSelect
                    name="personId"
                    required
                    label="Person"
                    placeholder="Type a name"
                    options={people
                      .filter((p) => !onClockIds.has(p.id))
                      .map((p) => ({ value: String(p.id), label: `${p.lastName}, ${p.firstName}` }))}
                  />
                </div>
                <button className="btn-primary shrink-0">Clock In</button>
              </PunchForm>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

function Tile({ label, value, tone }: { label: string; value: number | string; tone?: "emerald" | "amber" }) {
  const color = tone === "emerald" ? "text-emerald-700" : tone === "amber" ? "text-amber-700" : "text-slate-900";
  return (
    <div className="card p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 font-display text-3xl font-bold tabular-nums ${color}`}>
        <CountUpText text={value} />
      </p>
    </div>
  );
}
