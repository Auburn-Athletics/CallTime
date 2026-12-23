import { features } from "@/lib/features";
import Link from "next/link";
import { Fragment } from "react";
import { notFound } from "next/navigation";
import { addShift, removeShift, updateShiftTimes } from "@/app/actions";
import { ActivityList } from "@/components/activity-list";
import { CrewPicker, type CrewHours } from "@/components/crew-picker";
import { isPayAction, listAudit } from "@/lib/audit";
import { personLimit, weeklyLimits } from "@/lib/settings";
import { CoverageBar, PageHeader, SeenEye, ShiftTag, ShowTypeChip } from "@/components/ui";
import {
  coverage,
  eligibleByPosition,
  lateByPosition,
  onShowByPosition,
  leftOutByPosition,
  type Eligible,
  type LateEligible,
  type OnShowEligible,
  type LeftOut,
  type EventWithShifts,
  getEvent,
  gamePayRates,
  getEventGroup,
  listPeople,
  listPositions,
  listShowTypes,
  pickupCandidates,
  sentTo,
  type PickupCandidate,
  type ShiftRow,
  weekHours,
  showLevels,
} from "@/lib/data";
import { dayKey, formatDay, formatHours, formatTime, nowLocal, toInputValue } from "@/lib/time";
import { atLeast, can, canManageGames, canSchedule, isAdmin, publishCheck, requirePage } from "@/lib/permissions";
import { EmployeeGame } from "./employee-game";
import { gameShiftDetails, listShiftDetailTemplates, shiftDetailsFor } from "@/lib/shift-details";
import { GameShiftDetailsForm } from "./game-shift-details";
import { ProductionBookUpload } from "./production-book-upload";
import { bookKeyOf, booksForGames } from "@/lib/production-books";
import { HelpTip } from "@/components/help-tip";
import { payBasis, perHour, pickRate, rateLabel, ratesOf, type Rate } from "@/lib/pay";
import { GamePay, type GamePayRow } from "./game-pay";
import { UseCrewFrom } from "@/components/use-crew-from";
import { ChangeGameTimes, SavedCrews, SuggestCrew } from "@/components/crew-helpers";
import { ShowLevelPicker } from "@/components/show-level-picker";
import { levelsOf } from "@/lib/show-levels";

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; told?: string; issues?: string }>;
}) {
  const viewer = await requirePage("employee");
  // Employees get a read-only game page instead of the No Access page (Dec 7 list, Jake).
  if (!atLeast(viewer, "scheduler")) return <EmployeeGame viewer={viewer} eventId={Number((await params).id)} />;
  const query = await searchParams;
  const savedDraft = query.saved === "draft";
  const told = query.saved === "changed" ? Number(query.told) || 0 : 0;
  const issueCount = Number(query.issues) || 0;
  const mayPublish = await publishCheck(viewer);
  const { id } = await params;
  const opened = await getEvent(Number(id));
  if (!opened) notFound();
  // A game with two crews (broadcast and videoboard) shows both, first crew first.
  const crews = await getEventGroup(opened);
  const event = crews[0];
  const [allPositions, showTypes, staff, levelMap] = await Promise.all([
    listPositions(),
    listShowTypes(),
    listPeople({ includeInactive: true }),
    showLevels(),
  ]);
  const positionNameOf = new Map(allPositions.map((p) => [p.id, p.name]));
  const nameOf = new Map(staff.map((p) => [p.id, p.name]));
  // Hours each available person is scheduled the week of the game, and their weekly limit, for the crew picker.
  const [week, limits] = await Promise.all([
    weekHours(
      staff.map((p) => p.id),
      dayKey(event.callTime),
    ),
    weeklyLimits(),
  ]);
  const hours: CrewHours = Object.fromEntries(
    staff.map((p) => [p.id, { week: week.get(p.id) ?? 0, limit: personLimit(p, limits, dayKey(event.callTime)) }]),
  );
  // Released shifts not picked up yet, with who could pick each one up and their hours left that week.
  const now = nowLocal();
  const takers = new Map<number, PickupCandidate[]>();
  for (const crew of crews)
    for (const s of crew.shifts)
      if (s.releasedAt && s.personId === s.releasedById && s.publishedAt && s.startsAt > now)
        takers.set(
          s.id,
          (await pickupCandidates({ ...s, showTypeId: crew.showTypeId })).filter((c) => sentTo(s, c.id)),
        );
  const eligibleOf = await Promise.all(crews.map((crew) => eligibleByPosition(crew)));
  const lateOf = await Promise.all(crews.map((crew) => lateByPosition(crew)));
  const onShowOf = await Promise.all(crews.map((crew) => onShowByPosition(crew)));
  const leftOutOf = await Promise.all(crews.map((crew) => leftOutByPosition(crew)));
  // Who changed this game: crews, publishing, releases and pickups.
  // Pay entries stay with people who may see pay: a scheduler reads this too (Campus IT advice, Dec 4 2026).
  const mayPayEntries = can(viewer, "payroll");
  const history = (await listAudit({ eventIds: [...new Set([event.groupId ?? event.id, ...crews.map((c) => c.id)])], limit: 50 })).filter(
    (e) => mayPayEntries || !isPayAction(e.action),
  );
  const canGame = crews.every((crew) => canManageGames(viewer, crew.showTypeId));
  // Pay for This Game (Jake, 2026-10-29): administrators (and roles with Payroll and Reports) set a different rate per position.
  const mayPay = can(viewer, "payroll");
  // Shift Details for This Game (Jake, 2026-11-01): administrators change one game's box.
  const [detailTemplates, ownDetails] = isAdmin(viewer)
    ? await Promise.all([listShiftDetailTemplates(), gameShiftDetails(crews.map((c) => c.id))])
    : [[], new Map()];
  // Production Book for This Game (Jake, 2026-12-09): administrators and the game's schedulers upload it when Production Books is on.
  const bookOn = features().productionBooks && canGame;
  const book = bookOn ? (await booksForGames([bookKeyOf(event)])).get(bookKeyOf(event)) : undefined;
  const special = mayPay ? await gamePayRates(crews.map((c) => c.id)) : new Map<number, Map<number, number>>();
  const payRows = (crew: EventWithShifts): GamePayRow[] => {
    const typeName = showTypes.find((t) => t.id === crew.showTypeId)?.name;
    return [...new Set(crew.shifts.map((s) => s.positionId))].map((positionId) => {
      const p = allPositions.find((x) => x.id === positionId);
      const usual: Rate | null = p?.hourlyOnly
        ? p.hourlyRateCents == null
          ? null
          : { basis: "hourly", cents: p.hourlyRateCents, plain: true }
        : pickRate(typeName, ratesOf(p));
      return {
        positionId,
        name: p?.name ?? "Position",
        usualCents: usual?.cents ?? null,
        usualLabel: usual ? rateLabel(usual) : null,
        gameCents: special.get(crew.id)?.get(positionId) ?? null,
      };
    });
  };
  const hasSpecial = crews.some((c) => (special.get(c.id)?.size ?? 0) > 0);
  const twoCrews = crews.length > 1;
  // Each crew can have its own call time and on air (Jake, 2026-10-13); then the times show by each crew.
  const ownTimes = crews.some((c) => c.callTime !== event.callTime || c.startsAt !== event.startsAt || c.endsAt !== event.endsAt);
  // Always both, by name (Dec 1 list, Jake: make call time and game time clearer in the header).
  const timesOf = (c: EventWithShifts) => (
    <>
      <HelpTip term="Call Time" /> {formatTime(c.callTime)} · <HelpTip term="Game Time" /> {formatTime(c.startsAt)} – {formatTime(c.endsAt)}
    </>
  );

  /** One crew's positions, with its picker, coverage and Add a spot. */
  const crewBlock = (
    crew: EventWithShifts,
    eligible: Record<number, Eligible[]>,
    late: Record<number, LateEligible[]>,
    onShow: Record<number, OnShowEligible[]>,
    leftOut: Record<number, LeftOut[]>,
  ) => {
    const c = coverage(crew);
    const can = (positionId: number) => canSchedule(viewer, crew.showTypeId, positionId);
    const addable = allPositions.filter((p) => can(p.id));
    // One group per position, in the order shifts come back (position order).
    const groups: { positionId: number; positionName: string; shifts: ShiftRow[] }[] = [];
    for (const s of crew.shifts) {
      const g = groups.find((x) => x.positionId === s.positionId);
      if (g) g.shifts.push(s);
      else groups.push({ positionId: s.positionId, positionName: s.positionName, shifts: [s] });
    }
    return (
      <div key={crew.id} className={twoCrews ? "mb-10" : ""}>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">
              {twoCrews ? `${showTypes.find((t) => t.id === crew.showTypeId)?.name ?? "No show type"} crew` : "Crew"}
            </h2>
            {ownTimes && (
              <p className="text-sm text-slate-600">
                {timesOf(crew)}
                {canGame && (
                  <Link href={`/events/${crew.id}/edit`} className="ml-2 text-xs font-medium whitespace-nowrap text-brand hover:underline">
                    Edit Times
                  </Link>
                )}
              </p>
            )}
          </div>
          <p className="text-sm text-slate-500">
            {c.confirmed}/{c.total} filled
            {c.open > 0 && <span className="font-medium text-amber-700"> · {c.open} open</span>}
          </p>
        </div>
        {/* Show Formats (Jake, 2026-11-26): a crew made as a smaller format, e.g. PCR-C. */}
        {crew.showFormat && (
          <p className="mb-3 text-sm text-slate-600">
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{crew.showFormat}</span>{" "}
            <span className="text-xs text-slate-500">show</span>
          </p>
        )}
        {/* Show Levels (Jake, 2026-11-26): a linear crew's level, which positions it takes away, and changing it. */}
        {(() => {
          const l = levelsOf(levelMap, crew.showTypeId);
          if (!l) return null;
          return (
            <div className="mb-3">
              <ShowLevelPicker
                eventId={crew.id}
                level={crew.showLevel}
                levels={l.levels.map((ids) => ids.flatMap((pid) => positionNameOf.get(pid) ?? []))}
                canChange={canManageGames(viewer, crew.showTypeId)}
              />
            </div>
          );
        })()}
        <div className="mb-4">
          <CoverageBar confirmed={c.confirmed} offered={c.offered} total={c.total} />
        </div>
        {/* Why some positions have no Select crew, and what the eye means (walkthrough, 2026-11-13). */}
        {(() => {
          const mine = groups.filter((g) => can(g.positionId)).map((g) => g.positionName);
          const anySeen = crew.shifts.some((s) => s.personId && s.seenAt);
          if (!anySeen && (isAdmin(viewer) || mine.length === groups.length)) return null;
          return (
            <p className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              {!isAdmin(viewer) && mine.length < groups.length && (
                <span>
                  {mine.length ? `You schedule ${mine.join(", ")}.` : "You don't schedule any positions on this game."} An administrator crews the
                  rest.
                </span>
              )}
              {anySeen && (
                <span className="inline-flex items-center gap-1">
                  <SeenEye seenAt="2000-01-01 00:00:00" className="text-slate-500" /> = they&rsquo;ve seen this shift
                </span>
              )}
            </p>
          );
        })()}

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
                      eventId={crew.id}
                      positionId={g.positionId}
                      positionName={g.positionName}
                      needed={rows.length}
                      eligible={eligible[g.positionId] ?? []}
                      late={late[g.positionId] ?? []}
                      onShow={onShow[g.positionId] ?? []}
                      leftOut={leftOut[g.positionId] ?? []}
                      assignedIds={assignedIds}
                      seen={Object.fromEntries(g.shifts.filter((s) => s.personId).map((s) => [s.personId!, s.seenAt]))}
                      openCount={posted.length}
                      hours={hours}
                      canPublish={mayPublish(crew.showTypeId, g.positionId)}
                      callTime={rows[0]?.startsAt ?? crew.callTime}
                      endTime={rows[0]?.endsAt ?? crew.endsAt}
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
                      <span className={s.personName ? "font-medium" : "text-slate-500"}>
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
                        {s.startsAt !== crew.callTime && (
                          <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200 ring-inset">
                            Call {formatTime(s.startsAt)}
                          </span>
                        )}
                        {s.endsAt !== crew.endsAt && <span className="ml-2 text-xs font-normal text-slate-500">until {formatTime(s.endsAt)}</span>}
                      </span>
                      <span className="flex items-center gap-2">
                        <ShiftTag shift={s} />
                        {can(g.positionId) && (
                          <>
                            <details key={`${s.startsAt}-${s.endsAt}`} className="relative">
                              <summary className="cursor-pointer list-none rounded-md px-2 py-1 text-xs font-medium text-brand hover:bg-slate-100">
                                Change Times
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
                                <button className="btn-primary w-full">Save Times</button>
                                <p className="text-slate-500">Changing times puts the shift back to unpublished until you publish again.</p>
                              </form>
                            </details>
                            {!s.personId && (
                              <form action={removeShift}>
                                <input type="hidden" name="shiftId" value={s.id} />
                                <button className="btn btn-sm text-slate-500 hover:text-red-600" title="Remove this open spot">
                                  Remove Spot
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
            <input type="hidden" name="eventId" value={crew.id} />
            <select name="positionId" className="input max-w-xs" aria-label="Position to add" required>
              {addable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button className="btn-secondary">Add a Spot</button>
          </form>
        )}
      </div>
    );
  };

  return (
    <>
      <PageHeader
        plain
        title={event.title}
        subtitle={
          ownTimes ? (
            `${formatDay(event.startsAt)} · each crew has its own times, listed with it below`
          ) : (
            <>
              {formatDay(event.startsAt)} · {timesOf(event)}
            </>
          )
        }
        actions={
          <>
            <Link href={`/events/${event.id}/call-sheet`} className="btn-secondary">
              Call Sheet
            </Link>
            {/* Use Crew From (Jake, 2026-11-17), Suggest Crew and Saved Crews (Dec 21 list): on games still to come, for crews this person schedules. */}
            {event.endsAt > now &&
              crews.map((crew) => {
                const label = crews.length > 1 ? showTypes.find((t) => t.id === crew.showTypeId)?.name : undefined;
                const mine = crew.shifts.filter((s) => canSchedule(viewer, crew.showTypeId, s.positionId));
                const hasEmpty = mine.some((s) => !s.personId && !s.pickup);
                if (!mine.length) return null;
                return (
                  <Fragment key={crew.id}>
                    {hasEmpty && <SuggestCrew eventId={crew.id} label={label} />}
                    <SavedCrews eventId={crew.id} label={label} />
                    {hasEmpty && <UseCrewFrom eventId={crew.id} label={label} />}
                  </Fragment>
                );
              })}
            {canGame && event.endsAt > now && <ChangeGameTimes eventId={event.id} startsAt={toInputValue(event.startsAt)} />}
            {canGame && (
              <Link href={`/events/${event.id}/edit`} className="btn-secondary">
                Edit Game
              </Link>
            )}
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
        {crews.map((crew) => (
          <ShowTypeChip key={crew.id} showType={showTypes.find((t) => t.id === crew.showTypeId)} />
        ))}
        {event.opponent && (
          <span className="font-medium text-slate-800">
            {event.homeAway === "away" ? "at" : "vs."} {event.opponent}
          </span>
        )}
        {event.homeAway && <span className="capitalize">{event.homeAway}</span>}
        {event.venue && <span>{event.venue}</span>}
        {event.outlet && <span>{event.outlet}</span>}
      </div>
      {/* Right after Add Game (Nov 27 list, Jake): it's saved, and stays a draft until it's published. */}
      {savedDraft && (
        <p className="mb-6 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-200" role="status">
          ✓ Saved as a draft. Pick the crew, then publish; the crew won&rsquo;t see it until it&rsquo;s published.
        </p>
      )}
      {/* Editing a published game (Dec 1 list, Jake): who was told, and whether the schedule check found anything. */}
      {told > 0 && (
        <p
          className={`mb-6 rounded-lg px-4 py-3 text-sm ring-1 ${issueCount ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-emerald-50 text-emerald-900 ring-emerald-200"}`}
          role="status"
        >
          ✓ Saved. {told} {told === 1 ? "person was" : "people were"} told this game changed.{" "}
          {issueCount
            ? `The schedule check found ${issueCount} ${issueCount === 1 ? "thing" : "things"} to look at with the new times. Open Check Schedule on the Schedule page.`
            : "The schedule check found no conflicts with the new times."}
        </p>
      )}
      {event.notes && (
        <div className="card mb-6 p-4">
          <p className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">Notes for the crew</p>
          <p className="text-sm whitespace-pre-line text-slate-700">{event.notes}</p>
        </div>
      )}

      {crews.map((crew, i) => crewBlock(crew, eligibleOf[i], lateOf[i], onShowOf[i], leftOutOf[i]))}

      {mayPay && crews.some((c) => c.shifts.length > 0) && (
        <details className="card mt-8" open={hasSpecial}>
          <summary className="cursor-pointer p-4 font-semibold">
            Pay for This Game
            {hasSpecial && (
              <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200 ring-inset">
                Special rates set
              </span>
            )}
          </summary>
          <div className="space-y-6 px-4 pb-4">
            <p className="text-sm text-slate-600">
              A different rate for this game only, such as extra pay over a holiday or school break. Everyone in that position on this game is paid it
              instead of their usual rate; full-time staff still aren&rsquo;t paid. Leave a box blank for the usual rate. Payroll and the schedule
              budget use it, and employees don&rsquo;t see pay.
            </p>
            {crews
              .filter((c) => c.shifts.length > 0)
              .map((crew) => {
                const typeName = showTypes.find((t) => t.id === crew.showTypeId)?.name;
                return (
                  <GamePay
                    key={crew.id}
                    eventId={crew.id}
                    heading={twoCrews ? `${typeName ?? "No show type"} crew` : undefined}
                    unit={perHour(payBasis(typeName)) ? "per hour" : "per game"}
                    rows={payRows(crew)}
                  />
                );
              })}
          </div>
        </details>
      )}

      {isAdmin(viewer) && (
        <details className="card mt-8" open={crews.some((c) => ownDetails.has(c.id))}>
          <summary className="cursor-pointer p-4 font-semibold">
            Shift Details for This Game
            {crews.some((c) => ownDetails.has(c.id)) && (
              <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200 ring-inset">
                Changed for this game
              </span>
            )}
          </summary>
          <div className="space-y-6 px-4 pb-4">
            <p className="text-sm text-slate-600">
              What the crew sees when they tap Shift Details. Anything typed here replaces the template from Admin settings › Shift Details for this
              game only; a blank box keeps the template&apos;s, shown in grey.
            </p>
            {crews.map((crew) => {
              const typeName = showTypes.find((t) => t.id === crew.showTypeId)?.name ?? null;
              return (
                <div key={crew.id}>
                  {twoCrews && <h3 className="mb-2 font-semibold">{typeName ?? "No show type"} crew</h3>}
                  <GameShiftDetailsForm
                    eventId={crew.id}
                    saved={ownDetails.get(crew.id) ?? null}
                    template={shiftDetailsFor(detailTemplates, { ...crew, showTypeName: typeName })}
                  />
                </div>
              );
            })}
          </div>
        </details>
      )}

      {bookOn && (
        <details className="card mt-8" open={!!book}>
          <summary className="cursor-pointer p-4 font-semibold">
            Production Book for This Game
            {book && (
              <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200 ring-inset">
                Attached
              </span>
            )}
          </summary>
          <div className="space-y-3 px-4 pb-4">
            <p className="text-sm text-slate-600">
              Upload this game&apos;s production book. Camera ops, replay operators, TDs and engineers get a Show at a Glance button on their shift
              with just what they need from it. The file itself isn&apos;t kept, only what was read.
            </p>
            <ProductionBookUpload
              eventId={event.id}
              saved={
                book
                  ? {
                      awayTeam: book.awayTeam,
                      sourceName: book.sourceName,
                      uploaded: formatDay(book.uploadedAt),
                      cameras: book.book.cameras.length,
                      replay: book.book.replay.length,
                    }
                  : null
              }
            />
          </div>
        </details>
      )}

      <details className="card mt-8">
        <summary className="cursor-pointer p-4 font-semibold">History</summary>
        <ActivityList entries={history} empty="No changes recorded yet." />
      </details>
    </>
  );
}

const hrs = (h: number) => `${formatHours(h)} ${h === 1 ? "hr" : "hrs"}`;

/** Under a released shift: who was told about it and can pick it up, with the hours each has left that week. */
function Takers({ note, list }: { note: string | null; list: PickupCandidate[] }) {
  return (
    <div className="w-full rounded-lg bg-violet-50/60 px-3 py-2 text-xs text-violet-900">
      {note && <p className="mb-1">Note: &ldquo;{note}&rdquo;</p>}
      {list.length ? (
        <>
          <p className="mb-1 font-medium">
            {list.length} {list.length === 1 ? "person" : "people"} can pick it up{features().hourLimits ? " (hours left that week)" : ""}:
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {[...list]
              .sort((a, b) => (b.hoursLeft ?? Infinity) - (a.hoursLeft ?? Infinity) || a.name.localeCompare(b.name))
              .map((c) => (
                <li key={c.id} className="rounded-full bg-white px-2 py-0.5 ring-1 ring-violet-200">
                  {c.name}
                  {features().hourLimits && ` · ${c.hoursLeft == null ? "no limit" : hrs(c.hoursLeft)}`}
                </li>
              ))}
          </ul>
        </>
      ) : (
        <p>No one qualified is free for this shift{features().hourLimits ? " with hours left that week" : ""}.</p>
      )}
    </div>
  );
}
