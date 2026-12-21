import { features } from "@/lib/features";
import { clocksIn } from "@/lib/employee-types";
import { clockContext, clockStatus, shouldBeClockedIn, type ClockStatus } from "@/lib/clock-status";
import { hoursMinutesText } from "@/lib/duration";
import Link from "next/link";
import { clockForPerson } from "@/app/actions";
import { PunchForm } from "../punch-form";
import { AttendanceActions } from "@/components/attendance";
import { ATTENDANCE_TEXT } from "@/lib/attendance-text";
import { LiveRefresh } from "@/components/live-refresh";
import { Empty, Tally } from "@/components/ui";
import { listEvents, listPeople, listShowTypes, punchesFor, minutesLate } from "@/lib/data";
import { can, isAdmin, requirePage } from "@/lib/permissions";
import { addDays, addMinutes, formatTime, hoursBetween, nowLocal, today } from "@/lib/time";
import { FullScreenButton } from "./full-screen";
import { ReplacementFinder } from "@/components/replacement-finder";

export const metadata = { title: "Game Day Board" };

type Status = ClockStatus;

/**
 * The Game Day Board (Jake, 2026-11-13): today's games on one live screen for the control room. Each crew
 * member shows as in, due, missing or marked, with their phone a tap away and the No-show button right there.
 * It refreshes itself every 10 seconds. Scheduled vs. Actual (Reports) is the same picture after the fact.
 */
export default async function GameDayBoardPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  // Schedulers see the board too, read-only (Jake, 2026-11-26); clocking someone in and No-show stay with Time Clock.
  const me = await requirePage("scheduler");
  const manage = can(me, "timeClock");
  const Heading = manage ? "h2" : "h1";
  const { all } = await searchParams;
  const now = nowLocal();
  const day = today();
  const [games, punches, people, types] = await Promise.all([listEvents(day, addDays(day, 1)), punchesFor(day), listPeople(), listShowTypes()]);
  // Full-time staff don't clock in, so they're never Missing or Due (Nov 30 list, Jake).
  const fullTime = new Set(people.filter((p) => !clocksIn(p.type)).map((p) => p.id));
  // Full-time staff see phone numbers unless an administrator turned that off (Full-Time Staff Access, Dec 7).
  const phoneOf = new Map(manage || features().boardPhones ? people.map((p) => [p.id, p.phone]) : []);
  const typeName = new Map(types.map((t) => [t.id, t.name]));
  // The same clock-in data and status rules as the Time Clock page (src/lib/clock-status.ts).
  const ctx = clockContext(punches, fullTime);
  // Games still to come or under way, unless "Show finished games" is on.
  const shown = games.filter((g) => all || g.endsAt > now);

  const rows = shown.map((g) => ({
    game: g,
    crew: g.shifts
      .filter((s) => s.status !== "declined")
      .map((s) => {
        const punch = ctx.punchOf.get(s.id);
        const status = clockStatus(s, ctx, now);
        // When they said they'd get there (Running Late, Jake 2026-11-17).
        const eta =
          s.runningLateMinutes && s.runningLateAt
            ? addMinutes(s.runningLateAt > s.startsAt ? s.runningLateAt : s.startsAt, s.runningLateMinutes)
            : null;
        return { shift: s, punch, status, eta, late: punch ? minutesLate(punch.shiftStart, punch.clockIn) : 0 };
      }),
  }));
  // The tiles count all of today's games (finished ones too), as the Time Clock does, not just the ones listed below.
  const crew = games
    .flatMap((g) => g.shifts.filter((s) => s.status !== "declined").map((s) => ({ shift: s, status: clockStatus(s, ctx, now) })))
    .filter((c) => c.status !== "open" && c.status !== "salaried");
  const count = (...s: Status[]) => crew.filter((c) => s.includes(c.status)).length;
  // On the Clock is everyone with an open clock-in today, as on the Time Clock (full-time staff and anyone clocked in with no shift included).
  const onClock = punches.filter((p) => !p.clockOut).length;
  // Missing is the Time Clock's "Should be clocked in" list: started, no clock-in, running late included.
  const missing = crew.filter((c) => shouldBeClockedIn(c.status, c.shift, now)).length;
  const stillDue = crew.filter((c) => (c.status === "due" || c.status === "running-late") && !shouldBeClockedIn(c.status, c.shift, now)).length;

  return (
    <div id="game-day-board" className="overflow-auto rounded-2xl bg-[#0b1220] p-4 text-[#f1f5f9] sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          {/* The page's own title for full-time staff, who don't get the Time Clock heading above it (walkthrough, Dec 7). */}
          <Heading className="font-display text-3xl leading-none font-bold tracking-wide text-white uppercase sm:text-4xl">Game Day Board</Heading>
          <p className="mt-1 text-sm text-[#cbd5e1]">
            {shown.length} {shown.length === 1 ? "game" : "games"} today · updates every 10 seconds
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="[&_span]:!text-[#cbd5e1]">
            <LiveRefresh seconds={10} />
          </span>
          <Link href={all ? "/time-clock/board" : "/time-clock/board?all=1"} className="btn-secondary">
            {all ? "Hide Finished Games" : "Show Finished Games"}
          </Link>
          <FullScreenButton />
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <BoardTile label="On the Clock" value={onClock} tone="text-emerald-300" />
        <BoardTile label="Missing" value={missing} tone={missing ? "text-red-300" : "text-white"} />
        <BoardTile label="Still Due" value={stillDue} tone="text-amber-300" />
        <BoardTile label="No-Shows" value={count("no_show")} tone={count("no_show") ? "text-red-300" : "text-white"} />
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl bg-white/5 p-6 [&_*]:!text-[#cbd5e1]">
          <Empty>No more games today.</Empty>
        </div>
      ) : (
        <div className={`grid gap-4 ${rows.length > 1 ? "xl:grid-cols-2" : ""}`}>
          {rows.map(({ game, crew }) => {
            const onAir = game.startsAt <= now && game.endsAt > now;
            const toCall = Math.round(hoursBetween(now, game.callTime) * 60);
            return (
              <section key={game.id} className="rounded-xl border border-white/10 bg-white/[0.04]">
                <header className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 p-4">
                  <div className="min-w-0">
                    <h3 className="font-display text-2xl leading-tight font-bold tracking-wide text-white uppercase">{game.title}</h3>
                    <p className="text-sm text-[#cbd5e1]">{[typeName.get(game.showTypeId ?? -1), game.venue].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="text-sm sm:text-right">
                    {onAir ? (
                      <Tally tone="live" className="!text-white">
                        On Air
                      </Tally>
                    ) : game.endsAt <= now ? (
                      <Tally tone="off" className="!text-[#cbd5e1]">
                        Finished
                      </Tally>
                    ) : toCall > 0 ? (
                      <span className="text-[#cbd5e1]">Call in {hoursMinutesText(toCall)}</span>
                    ) : (
                      <Tally tone="wait" className="!text-[#fde68a]">
                        Crew Call
                      </Tally>
                    )}
                    <p className="mt-1 text-[#cbd5e1] time">
                      Call {formatTime(game.callTime)} · Air {formatTime(game.startsAt)}
                    </p>
                  </div>
                </header>
                <ul className="divide-y divide-white/10">
                  {crew.map(({ shift, punch, status, late, eta }) => {
                    const phone = shift.personId ? phoneOf.get(shift.personId) : null;
                    return (
                      <li key={shift.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
                        <span className="w-28 shrink-0 text-xs font-semibold tracking-wide text-[#cbd5e1] uppercase">{shift.positionName}</span>
                        <span className="min-w-32 flex-1 font-medium text-white">
                          {shift.personName ?? <span className="text-[#cbd5e1]">Open spot</span>}
                        </span>
                        <StatusText status={status} late={late} punchIn={punch?.clockIn} startsAt={shift.startsAt} eta={eta} />
                        {(status === "late-missing" || status === "due" || status === "running-late") && phone && (
                          <a
                            href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                            className="inline-flex min-h-9 items-center rounded-md border border-white/25 px-2.5 text-xs font-semibold text-white hover:bg-white/10"
                          >
                            Call {phone}
                          </a>
                        )}
                        {game.endsAt > now && ["open", "late-missing", "due", "running-late", "no_show", "excused"].includes(status) && (
                          <ReplacementFinder
                            canAssign={isAdmin(me)}
                            shiftId={shift.id}
                            label={`${shift.positionName} · ${game.title} · ${formatTime(shift.startsAt)}`}
                          />
                        )}
                        {manage && (status === "late-missing" || (status === "running-late" && shift.startsAt <= now)) && (
                          <PunchForm action={clockForPerson} dark>
                            <input type="hidden" name="personId" value={shift.personId!} />
                            <input type="hidden" name="intent" value="in" />
                            <button className="min-h-9 rounded-md border border-white/25 px-2.5 text-xs font-semibold text-white hover:bg-white/10">
                              Clock In
                            </button>
                          </PunchForm>
                        )}
                        {manage &&
                          (status === "late-missing" ||
                            (status === "running-late" && shift.startsAt <= now) ||
                            status === "no_show" ||
                            status === "excused") && <AttendanceActions shiftId={shift.id} attendance={shift.attendance} dark />}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BoardTile({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
      <p className="text-xs font-semibold tracking-wide text-[#cbd5e1] uppercase">{label}</p>
      <p className={`mt-1 font-score text-4xl font-semibold ${tone}`}>{value}</p>
    </div>
  );
}

function StatusText({
  status,
  late,
  punchIn,
  startsAt,
  eta,
}: {
  status: Status;
  late: number;
  punchIn?: string;
  startsAt: string;
  eta: string | null;
}) {
  switch (status) {
    case "running-late":
      return (
        <Tally tone="wait" className="!text-[#fde68a]">
          Running late · ETA {formatTime(eta!)}
        </Tally>
      );
    case "in":
      return (
        <Tally tone={late ? "wait" : "ready"} className={late ? "!text-[#fde68a]" : "!text-[#a7f3d0]"}>
          In {formatTime(punchIn!)}
          {late ? ` · ${late}m late` : ""}
        </Tally>
      );
    case "out":
      return (
        <Tally tone="off" className="!text-[#cbd5e1]">
          Clocked Out
        </Tally>
      );
    case "late-missing":
      return (
        <Tally tone="live" className="!text-[#fecaca]">
          Missing since {formatTime(startsAt)}
        </Tally>
      );
    case "due":
      return (
        <Tally tone="wait" className="!text-[#fde68a]">
          Due {formatTime(startsAt)}
        </Tally>
      );
    case "salaried":
      return (
        <Tally tone="off" className="!text-[#cbd5e1]">
          Full-time · no clock-in
        </Tally>
      );
    case "no_show":
    case "excused":
      return (
        <Tally tone={status === "no_show" ? "live" : "off"} className="!text-[#e2e8f0]">
          {ATTENDANCE_TEXT[status]}
        </Tally>
      );
    default:
      return null;
  }
}
