"use client";

import { toast } from "@/components/toaster";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { createEvent, newGameCallRules, newGameHints, newGameShowFormats, newGameShowLevels } from "@/app/actions";
import { minutesBefore, ruleFor, type CallRule } from "@/lib/call-rules";
import type { ShowTypeWithPositions } from "@/lib/data";
import { addedOnSelectGames, isTrainingType } from "@/lib/positions";
import { levelsOf, takenAway, type ShowLevelMap } from "@/lib/show-levels";
import { formatsFor, type ShowFormat, type ShowFormatMap } from "@/lib/show-formats";
import { showColor } from "@/lib/show-colors";
import { addDays, formatDay, formatTime, toDate } from "@/lib/time";
import { hintKey, lastGameFor, type NewGameHints } from "@/lib/new-game-hints";

type Position = { id: number; name: string };

/**
 * New game, in the order a scheduler thinks about it: the day, the show
 * type, the positions that show type needs, the times, then notes for crew.
 */
export function NewGameForm({
  day,
  showTypes,
  allPositions,
  initialShowTypeId,
  onDone,
  onCancel,
}: {
  day: string;
  showTypes: ShowTypeWithPositions[];
  allPositions: Position[];
  initialShowTypeId?: number;
  /** In a pop-up on the schedule: stay there after creating instead of opening the game. */
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const [saving, startSaving] = useTransition();
  const [showTypeId, setShowTypeId] = useState<number | null>(initialShowTypeId ?? null);
  const showType = showTypes.find((t) => t.id === showTypeId);
  // Trainings (Jake, 2026-10-14): no game name, and a start and end time instead of call time and on air.
  const training = isTrainingType(showType);
  const noun = training ? "training" : "game";
  // A second crew on the same game, e.g. videoboard alongside broadcast. Its crew is listed after the first.
  const [second, setSecond] = useState(false);
  const [showTypeId2, setShowTypeId2] = useState<number | null>(null);
  const showType2 = second ? showTypes.find((t) => t.id === showTypeId2 && t.id !== showTypeId) : undefined;
  // Sports (Jake, 2026-10-29): a show type with sports (videoboard) asks which one, and its positions follow the sport.
  const [sportId, setSportId] = useState<number | null>(null);
  const [sportId2, setSportId2] = useState<number | null>(null);
  const sport = showType?.sports.find((x) => x.id === sportId);
  const sport2 = showType2?.sports.find((x) => x.id === sportId2);
  const needSport = !!showType?.sports.length && !sport;
  const needSport2 = !!showType2?.sports.length && !sport2;
  // Show Levels (Jake, 2026-11-26): a linear show is Level 1, 2 or 3, and each level takes positions away. Until the
  // scheduler picks one, a crew is at its show type's starting level.
  const [levels, setLevels] = useState<ShowLevelMap>({});
  useEffect(() => {
    let live = true;
    newGameShowLevels()
      .then((l) => live && setLevels(l))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const [pickedLevel, setPickedLevel] = useState<number | null>(null);
  const [pickedLevel2, setPickedLevel2] = useState<number | null>(null);
  const level = levelsOf(levels, showType?.id) ? (pickedLevel ?? levelsOf(levels, showType?.id)!.defaultLevel) : null;
  const level2 = levelsOf(levels, showType2?.id) ? (pickedLevel2 ?? levelsOf(levels, showType2?.id)!.defaultLevel) : null;
  // Show Formats (Jake, 2026-11-26): a smaller named crew instead of the usual positions, e.g. PCR-C on digital
  // baseball and softball (Director, 2 Cameras, EIC, Bug Op). Offered only for the sports it's set up for.
  const [formats, setFormats] = useState<ShowFormatMap>({});
  useEffect(() => {
    let live = true;
    newGameShowFormats()
      .then((f) => live && setFormats(f))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const [formatName, setFormatName] = useState("");
  const [formatName2, setFormatName2] = useState("");
  const formatList = showType && !needSport ? formatsFor(formats, showType.id, sport?.name, showType.sports.length > 0) : [];
  const formatList2 = showType2 && !needSport2 ? formatsFor(formats, showType2.id, (sport2 ?? sport)?.name, showType2.sports.length > 0) : [];
  const format = formatList.find((f) => f.name === formatName);
  const format2 = formatList2.find((f) => f.name === formatName2);
  const formatCrew = format && formatPositions(format, allPositions);
  const formatCrew2 = format2 && formatPositions(format2, allPositions);
  // A format lists the whole crew, so a level takes nothing more away.
  const away = format ? new Set<number>() : takenAway(levels, showType?.id, level);
  const away2 = format2 ? new Set<number>() : takenAway(levels, showType2?.id, level2);
  // Sport, venue and network (fresh-eyes review, Jake 2026-11-26), as Edit Game has them. A show type with a sports
  // list picks one above; any other types it, with the sports used before offered.
  const [hints, setHints] = useState<NewGameHints | null>(null);
  const [sportText, setSportText] = useState("");
  const sportName = sport?.name ?? (showType?.sports.length ? "" : sportText.trim());
  const [venueTyped, setVenue] = useState<string | null>(null);
  const [outlet, setOutlet] = useState("");
  // The venue that sport was last played at, until the scheduler types one.
  const venue = venueTyped ?? (sportName ? (hints?.venueBySport[sportName.toLowerCase()] ?? "") : "");
  // The first crew's times start from the last game of that sport (or show type) instead of the same 5p/6p/9p for
  // every game; the second crew's follow them until changed.
  const lastGame = lastGameFor(hints, showTypeId, sportName);
  const [typedTimes, setTimes] = useState<Times | null>(null);
  const times: Times = typedTimes ?? (lastGame ? { start: lastGame.start, onAir: lastGame.onAir, end: lastGame.end } : DEFAULT_TIMES);
  const [times2, setTimes2] = useState<Partial<Times>>({});
  const [gameDay, setGameDay] = useState(day);
  // Opponent, home or away, and the game's name made from them until the scheduler types one (Nov 27 list, Jake).
  const [opponent, setOpponent] = useState("");
  const [homeAway, setHomeAway] = useState<"home" | "away" | "">("");
  const [typedTitle, setTypedTitle] = useState<string | null>(null);
  const titleTyped = typedTitle !== null;
  const suggestedTitle = opponent.trim() ? `${sportName || showType?.name || "Game"} ${homeAway === "away" ? "at" : "vs."} ${opponent.trim()}` : "";
  const title = typedTitle ?? suggestedTitle;
  const setTitle = (t: string) => setTypedTitle(t);
  // Call Time Rules (Jake, 2026-11-24): each position's call comes from the game time (on air). Until the scheduler
  // types a call time, the call time box shows the earliest one; positions no rule covers start then.
  const [rules, setRules] = useState<CallRule[]>([]);
  useEffect(() => {
    let live = true;
    newGameCallRules()
      .then((r) => live && setRules(r))
      .catch(() => {});
    newGameHints()
      .then((h) => live && setHints(h))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const [useRules, setUseRules] = useState(true);
  const [useRules2, setUseRules2] = useState(true);
  const [startTyped, setStartTyped] = useState(false);
  const plan = useRules ? rulePlan(rules, showType, sportName || undefined, formatCrew ?? sport?.positions, gameDay, times.onAir, away) : null;
  const shownTimes = plan && !startTyped ? { ...times, start: plan.earliest } : times;
  const crew2Times = { ...shownTimes, ...times2 };
  const plan2 = useRules2
    ? rulePlan(rules, showType2, (sport2 ?? sport)?.name, formatCrew2 ?? sport2?.positions, gameDay, crew2Times.onAir, away2)
    : null;
  const shownTimes2 = plan2 && !("start" in times2) ? { ...crew2Times, start: plan2.earliest } : crew2Times;
  const ruled = (n: 1 | 2) => !training && rules.length > 0 && !!(n === 1 ? showType : showType2);
  // Repeat on weekdays through a last day, like Availability (Jake, 2026-10-14). Trainings only: games don't repeat.
  const [repeat, setRepeat] = useState<number[]>([]);
  const [until, setUntil] = useState("");
  const count = training ? repeatCount(gameDay, repeat, until) : 1;
  const startRepeat = (days: number[]) => {
    setRepeat(days);
    if (days.length && !until) setUntil(addDays(gameDay, 28));
  };

  const blockedBy = !showType
    ? "Pick a show type to choose positions, then you can create it."
    : second && !showType2
      ? "Pick the second crew's show type, or remove the second crew."
      : needSport || needSport2
        ? "Pick the sport: it decides which positions the crew needs."
        : count > MAX_REPEATS
          ? `That repeats ${count} times; ${MAX_REPEATS} is the most at once.`
          : training && repeat.length > 0 && !until
            ? "Pick the last day it repeats."
            : null;

  return (
    <form
      action={
        onDone
          ? (form: FormData) =>
              startSaving(async () => {
                await createEvent(form);
                // Confirms it was saved, as a draft until it's published (Nov 27 list, Jake).
                toast(`Saved ${noun === "game" ? "the game" : noun} as a draft. Crew won't see it until you publish.`);
                onDone();
              })
          : createEvent
      }
      className={onDone ? "divide-y divide-slate-100" : "card max-w-3xl divide-y divide-slate-100"}
    >
      {onDone && <input type="hidden" name="stay" value="1" />}
      <Step n={1} title="Day and show type">
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="label">Day</span>
            <input type="date" name="day" required value={gameDay} onChange={(e) => setGameDay(e.target.value)} className="input" />
          </label>
          <label>
            <span className="label">Show type</span>
            <select
              name="showTypeId"
              required
              value={showTypeId ?? ""}
              onChange={(e) => {
                setShowTypeId(Number(e.target.value) || null);
                setSportId(null);
                setPickedLevel(null);
                setFormatName("");
              }}
              className="input"
            >
              <option value="" disabled>
                Choose a show type
              </option>
              {showTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {showType && showType.sports.length > 0 && (
            <SportSelect
              name="sport"
              showType={showType}
              value={sportId}
              onChange={(id) => {
                setSportId(id);
                setFormatName("");
              }}
            />
          )}
          {showType2 && showType2.sports.length > 0 && (
            <SportSelect
              name="sport2"
              showType={showType2}
              value={sportId2}
              onChange={(id) => {
                setSportId2(id);
                setFormatName2("");
              }}
            />
          )}
          {showType && formatList.length > 0 && (
            <FormatSelect
              name="format"
              showType={showType}
              formats={formatList}
              allPositions={allPositions}
              value={formatName}
              onChange={setFormatName}
            />
          )}
          {showType2 && formatList2.length > 0 && (
            <FormatSelect
              name="format2"
              showType={showType2}
              formats={formatList2}
              allPositions={allPositions}
              value={formatName2}
              onChange={setFormatName2}
            />
          )}
          {showType && level != null && (
            <LevelSelect
              name="level"
              showType={showType}
              count={levelsOf(levels, showType.id)!.levels.length}
              value={level}
              onChange={setPickedLevel}
            />
          )}
          {showType2 && level2 != null && (
            <LevelSelect
              name="level2"
              showType={showType2}
              count={levelsOf(levels, showType2.id)!.levels.length}
              value={level2}
              onChange={setPickedLevel2}
            />
          )}
          {second ? (
            <label className="sm:col-start-2">
              <span className="flex items-baseline justify-between">
                <span className="label">Second show type</span>
                <button
                  type="button"
                  onClick={() => {
                    setSecond(false);
                    setShowTypeId2(null);
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-red-700"
                >
                  Remove
                </button>
              </span>
              <select
                name="showTypeId2"
                required
                value={showTypeId2 ?? ""}
                onChange={(e) => {
                  setShowTypeId2(Number(e.target.value) || null);
                  setSportId2(null);
                  setPickedLevel2(null);
                  setFormatName2("");
                }}
                className="input"
              >
                <option value="" disabled>
                  Choose a second show type
                </option>
                {showTypes
                  .filter((t) => t.id !== showTypeId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            showTypes.length > 1 && (
              <button
                type="button"
                onClick={() => setSecond(true)}
                className="justify-self-start text-sm font-medium text-brand hover:underline sm:col-start-2"
              >
                + Add a second show type
              </button>
            )
          )}
          {training ? (
            <input type="hidden" name="title" value={showType?.name ?? ""} />
          ) : (
            <>
              {/* Opponent and home or away as their own fields (Nov 27 list, Jake); the game's name fills in from them. */}
              <label>
                <span className="label">Opponent</span>
                <input
                  name="opponent"
                  list="new-game-opponents"
                  value={opponent}
                  onChange={(e) => setOpponent(e.target.value)}
                  maxLength={80}
                  placeholder="Riverside"
                  className="input"
                />
              </label>
              <fieldset>
                <legend className="label">Home or away</legend>
                <div className="flex gap-1.5" role="radiogroup">
                  {(["home", "away"] as const).map((h) => (
                    <label
                      key={h}
                      className="flex h-10 flex-1 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-sm font-medium capitalize has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white"
                    >
                      <input
                        type="radio"
                        name="homeAway"
                        value={h}
                        checked={homeAway === h}
                        onChange={() => setHomeAway(h)}
                        className="sr-only"
                      />
                      {h}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="sm:col-span-2">
                <span className="label">Game</span>
                <input
                  name="title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Football vs. Riverside"
                  className="input"
                />
                {!titleTyped && suggestedTitle && <span className="mt-1 block text-xs text-slate-600">Filled in from the sport and opponent. Change it if you like.</span>}
              </label>
            </>
          )}
          {!training && (
            <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
              {!showType?.sports.length && (
                <label>
                  <span className="label">Sport</span>
                  <input
                    name="sport"
                    list="new-game-sports"
                    value={sportText}
                    onChange={(e) => setSportText(e.target.value)}
                    maxLength={40}
                    placeholder="Volleyball"
                    className="input"
                  />
                </label>
              )}
              <label>
                <span className="label">Venue</span>
                <input
                  name="venue"
                  list="new-game-venues"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  maxLength={120}
                  placeholder="Main Arena"
                  className="input"
                />
              </label>
              <label>
                <span className="label">Network</span>
                <input
                  name="outlet"
                  list="new-game-outlets"
                  value={outlet}
                  onChange={(e) => setOutlet(e.target.value)}
                  maxLength={80}
                  placeholder="ESPN+"
                  className="input"
                />
              </label>
              <Suggestions id="new-game-sports" values={hints?.sports} />
              <Suggestions id="new-game-venues" values={hints?.venues} />
              <Suggestions id="new-game-outlets" values={hints?.outlets} />
              <Suggestions id="new-game-opponents" values={hints?.opponents} />
            </div>
          )}
        </div>
      </Step>

      <Step n={2} title="Positions needed">
        {showType ? (
          <div className="space-y-6">
            {/* Keyed by show type so switching resets the boxes to that show type's list. */}
            {needSport ? (
              <p className="text-sm text-slate-500">Choose the {showType.name} sport to see its positions.</p>
            ) : (
              <PositionPicker
                key={`${showType.id}-${sport?.id ?? ""}-${level ?? ""}-${format?.name ?? ""}`}
                showType={showType}
                sport={sport}
                format={format && formatCrew ? { name: format.name, positions: formatCrew } : undefined}
                level={format ? null : level}
                away={away}
                allPositions={allPositions}
                crew={showType2 ? 1 : undefined}
              />
            )}
            {showType2 &&
              (needSport2 ? (
                <p className="text-sm text-slate-500">Choose the {showType2.name} sport to see its positions.</p>
              ) : (
                <PositionPicker
                  key={`2-${showType2.id}-${sport2?.id ?? ""}-${level2 ?? ""}-${format2?.name ?? ""}`}
                  showType={showType2}
                  sport={sport2}
                  format={format2 && formatCrew2 ? { name: format2.name, positions: formatCrew2 } : undefined}
                  level={format2 ? null : level2}
                  away={away2}
                  allPositions={allPositions}
                  crew={2}
                />
              ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">Choose a show type to see its positions.</p>
        )}
      </Step>

      <Step n={3} title={training ? "Time" : "Call Time"}>
        <div className="space-y-4">
          {lastGame && !typedTimes && (
            <p className="text-xs text-slate-500">
              Times from the {sportName && hints?.last[hintKey(showTypeId!, sportName)] ? sportName : showType?.name} {noun} on{" "}
              {formatDay(`${lastGame.day} 00:00:00`)}. Change any of them.
            </p>
          )}
          <TimeRow
            label={showType2 ? `${showType?.name} crew` : undefined}
            times={shownTimes}
            onChange={(t) => {
              if (t.start != null) setStartTyped(true);
              setTimes({ ...shownTimes, ...t });
            }}
            startEnd={training}
          />
          {ruled(1) && <RulePlan suffix="" on={useRules} setOn={setUseRules} plan={plan} onAir={shownTimes.onAir} />}
          {showType2 && (
            <>
              <TimeRow
                label={`${showType2.name} crew`}
                suffix="2"
                times={shownTimes2}
                onChange={(t) => setTimes2({ ...times2, ...t })}
                reset={Object.keys(times2).length ? () => setTimes2({}) : undefined}
              />
              {ruled(2) && <RulePlan suffix="2" on={useRules2} setOn={setUseRules2} plan={plan2} onAir={shownTimes2.onAir} />}
            </>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {training ? "Shifts run from start to end." : "Crew shifts run from call time to end."}{" "}
          {showType2 ? "The second crew uses the first crew's times unless you change them. " : ""}You can change one person&apos;s times after.
        </p>
        {training && <Repeat day={gameDay} repeat={repeat} setRepeat={startRepeat} until={until} setUntil={setUntil} count={count} noun={noun} />}
      </Step>

      <Step n={4} title="Notes for the crew">
        <textarea
          name="notes"
          rows={4}
          placeholder={
            training
              ? "What the training covers, where, and anything to bring."
              : "Directions, parking and what to wear.\ne.g. Park in Lot B, wear the department polo."
          }
          className="input"
        />
      </Step>

      {/* Why Create is greyed out, said beside it (Nov 27 list, Jake). */}
      {blockedBy && (
        <p className="px-5 pt-4 text-sm text-amber-900" role="status">
          {blockedBy}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 p-5">
        <button className="btn-primary" disabled={!!blockedBy || saving}>
          {saving ? "Creating…" : count > 1 ? `Create ${count} ${noun}s` : `Create ${noun}`}
        </button>
        {onCancel ? (
          <button type="button" onClick={onCancel} className="btn-secondary">
            Cancel
          </button>
        ) : (
          <Link href={`/schedule?view=day&date=${day}`} className="btn-secondary">
            Cancel
          </Link>
        )}
      </div>
    </form>
  );
}

type Times = { start: string; onAir: string; end: string };

/** Before there's an earlier game of that sport or show type to start from. */
const DEFAULT_TIMES: Times = { start: "17:00", onAir: "18:00", end: "21:00" };

/** Earlier values offered as the scheduler types (a datalist), so the same venue is spelled the same way. */
function Suggestions({ id, values }: { id: string; values?: string[] }) {
  if (!values?.length) return null;
  return (
    <datalist id={id}>
      {values.map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );
}

type Plan = { earliest: string; groups: { time: string; names: string[] }[]; others: string[] };

/**
 * Each position's call from the Call Time Rules for a crew's usual positions, earliest first; null when no rule
 * covers any of them or there's no game time. The server works out the same for the positions actually checked.
 */
function rulePlan(
  rules: CallRule[],
  showType: ShowTypeWithPositions | undefined,
  sportName: string | undefined,
  sportPositions: ShowTypeWithPositions["positions"] | undefined,
  day: string,
  onAir: string,
  away: Set<number>,
): Plan | null {
  if (!rules.length || !showType || isTrainingType(showType) || !/^\d{2}:\d{2}$/.test(onAir) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const game = { showTypeId: showType.id, sport: sportName ?? null, startsAt: `${day} ${onAir}:00` };
  const byTime = new Map<string, string[]>();
  const others: string[] = [];
  for (const p of (sportPositions ?? showType.positions).filter(
    (p) => !addedOnSelectGames({ name: p.positionName, someGames: p.someGames }) && !away.has(p.positionId),
  )) {
    const rule = ruleFor(rules, game, p.positionId);
    if (!rule) others.push(p.positionName);
    else {
      const at = minutesBefore(game.startsAt, rule.minutes);
      byTime.set(at, [...(byTime.get(at) ?? []), p.positionName]);
    }
  }
  if (!byTime.size) return null;
  const groups = [...byTime.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([time, names]) => ({ time, names }));
  return { earliest: groups[0].time.slice(11, 16), groups, others };
}

/** Under a crew's times: the calls the Call Time Rules give, and a box to type everyone's call by hand instead. */
function RulePlan({
  suffix,
  on,
  setOn,
  plan,
  onAir,
}: {
  suffix: string;
  on: boolean;
  setOn: (on: boolean) => void;
  plan: Plan | null;
  onAir: string;
}) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
      <input type="hidden" name={`callRules${suffix}`} value={on ? "1" : "0"} />
      <label className="flex cursor-pointer items-center gap-2 font-medium">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="h-4 w-4 accent-brand" />
        Use Call Time Rules
      </label>
      {on &&
        (plan ? (
          <ul className="mt-1 space-y-0.5 text-slate-600">
            {plan.groups.map((g) => (
              <li key={g.time}>
                <span className="font-medium text-slate-800">{formatTime(g.time)}</span> {g.names.join(", ")}
              </li>
            ))}
            {plan.others.length > 0 && (
              <li>
                <span className="font-medium text-slate-800">Call time</span> {plan.others.join(", ")}
              </li>
            )}
          </ul>
        ) : (
          <p className="mt-1 text-slate-500">
            {onAir ? "No rule covers this crew, so everyone starts at the call time." : "Add the on air time to set calls from the rules."}
          </p>
        ))}
      {!on && <p className="mt-1 text-slate-500">Everyone starts at the call time above.</p>}
    </div>
  );
}

const WEEKDAY_SHORT = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** The most games one New Game can repeat into; the server allows the same. */
const MAX_REPEATS = 60;
const weekdayOf = (d: string) => toDate(d).getUTCDay();
/** A show type for trainings, by its name (like pay rules, which go by show type names). */

/** How many games: the first day, plus each picked weekday after it through `until`. */
function repeatCount(day: string, repeat: number[], until: string) {
  if (!repeat.length || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{4}-\d{2}-\d{2}$/.test(until) || until < day) return 1;
  let n = 1;
  for (let d = addDays(day, 1); d <= until && n <= MAX_REPEATS; d = addDays(d, 1)) if (repeat.includes(weekdayOf(d))) n++;
  return n;
}

/** Repeat on weekdays through a last day, as on the Availability tab. Each repeat is its own game with the same crew needs. */
function Repeat({
  day,
  repeat,
  setRepeat,
  until,
  setUntil,
  count,
  noun,
}: {
  day: string;
  repeat: number[];
  setRepeat: (r: number[]) => void;
  until: string;
  setUntil: (u: string) => void;
  count: number;
  noun: string;
}) {
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day);
  const toggle = (d: number) => setRepeat(repeat.includes(d) ? repeat.filter((x) => x !== d) : [...repeat, d].sort());
  return (
    <fieldset className="mt-4">
      <legend className="label">Repeat on</legend>
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAY_SHORT.map((w, i) => (
          <label
            key={i}
            className="flex h-9 w-10 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-sm font-medium has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white"
          >
            <input
              type="checkbox"
              name="repeatDays"
              value={i}
              checked={repeat.includes(i)}
              onChange={() => toggle(i)}
              className="sr-only"
              aria-label={WEEKDAY_NAMES[i]}
            />
            {w}
          </label>
        ))}
      </div>
      {repeat.length ? (
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="label">Last day</span>
            <input type="date" name="untilDay" required min={day} value={until} onChange={(e) => setUntil(e.target.value)} className="input" />
          </label>
          <p className={`pb-2 text-xs ${count > MAX_REPEATS ? "text-red-700" : "text-slate-500"}`}>
            {count > MAX_REPEATS
              ? `That's more than ${MAX_REPEATS} ${noun}s. Pick an earlier last day.`
              : `Every ${repeat.map((d) => WEEKDAY_NAMES[d]).join(", ")}: ${count} ${count === 1 ? noun : `${noun}s`}, each with the same positions and times.`}
          </p>
        </div>
      ) : (
        <p className="mt-1 text-xs text-slate-500">
          Does not repeat.
          {valid && (
            <button type="button" className="ml-1 font-medium text-brand hover:underline" onClick={() => setRepeat([weekdayOf(day)])}>
              Repeat every {WEEKDAY_NAMES[weekdayOf(day)]}
            </button>
          )}
        </p>
      )}
    </fieldset>
  );
}

/** Call time, on air and end for one crew. The second crew's fields end in "2". */
function TimeRow({
  label,
  suffix = "",
  times,
  onChange,
  reset,
  startEnd,
}: {
  label?: string;
  suffix?: string;
  times: Times;
  onChange: (t: Partial<Times>) => void;
  reset?: () => void;
  /** Just a start and end time (trainings): no on air, and the start is the call time. */
  startEnd?: boolean;
}) {
  return (
    <div>
      {label && (
        <p className="mb-1 flex items-center gap-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {label}
          {reset && (
            <button type="button" onClick={reset} className="text-xs font-medium tracking-normal text-brand normal-case hover:underline">
              Use first crew&apos;s times
            </button>
          )}
        </p>
      )}
      <div className={`grid gap-3 sm:max-w-md ${startEnd ? "grid-cols-2" : "grid-cols-3"}`}>
        <label>
          <span className="label">{startEnd ? "Start time" : "Call time"}</span>
          <input
            type="time"
            name={`start${suffix}`}
            required
            value={times.start}
            onChange={(e) => onChange({ start: e.target.value })}
            className="input"
          />
        </label>
        {!startEnd && (
          <label>
            <span className="label">On air</span>
            <input type="time" name={`onAir${suffix}`} value={times.onAir} onChange={(e) => onChange({ onAir: e.target.value })} className="input" />
          </label>
        )}
        <label>
          <span className="label">{startEnd ? "End time" : "End"}</span>
          <input type="time" name={`end${suffix}`} required value={times.end} onChange={(e) => onChange({ end: e.target.value })} className="input" />
        </label>
      </div>
    </div>
  );
}

/** A format's crew as New Game lists positions, in the format's order; positions deleted since are left out. */
function formatPositions(format: ShowFormat, allPositions: Position[]): ShowTypeWithPositions["positions"] {
  return format.positions.flatMap((p) => {
    const name = allPositions.find((x) => x.id === p.positionId)?.name;
    return name ? [{ positionId: p.positionId, positionName: name, count: p.count, someGames: false }] : [];
  });
}

/**
 * Show Format (Jake, 2026-11-26): the usual crew, or a smaller named one such as PCR-C. Picking a format checks just
 * its positions. The format's name is saved on the game.
 */
function FormatSelect({
  name,
  showType,
  formats,
  allPositions,
  value,
  onChange,
}: {
  name: string;
  showType: ShowTypeWithPositions;
  formats: ShowFormat[];
  allPositions: Position[];
  value: string;
  onChange: (name: string) => void;
}) {
  const picked = formats.find((f) => f.name === value);
  return (
    <label>
      <span className="label">{showType.name} show</span>
      <select name={name} value={value} onChange={(e) => onChange(e.target.value)} className="input">
        <option value="">Usual crew</option>
        {formats.map((f) => (
          <option key={f.name} value={f.name}>
            {f.name}
          </option>
        ))}
      </select>
      {picked && (
        <span className="mt-1 block text-xs text-slate-500">
          {formatPositions(picked, allPositions)
            .map((p) => `${p.positionName}${p.count > 1 ? ` ×${p.count}` : ""}`)
            .join(", ")}
        </span>
      )}
    </label>
  );
}

/** Show Level for a show type with levels (linear): each level takes some positions away. The level is saved on the game. */
function LevelSelect({
  name,
  showType,
  count,
  value,
  onChange,
}: {
  name: string;
  showType: ShowTypeWithPositions;
  count: number;
  value: number;
  onChange: (level: number) => void;
}) {
  return (
    <label>
      <span className="label">{showType.name} level</span>
      <select name={name} value={value} onChange={(e) => onChange(Number(e.target.value))} className="input">
        {Array.from({ length: count }, (_, i) => (
          <option key={i + 1} value={i + 1}>
            Level {i + 1}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Which sport, for a show type whose crews differ by sport (videoboard). The sport is saved on the game. */
function SportSelect({
  name,
  showType,
  value,
  onChange,
}: {
  name: string;
  showType: ShowTypeWithPositions;
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const picked = showType.sports.find((x) => x.id === value);
  return (
    <label>
      <span className="label">{showType.name} sport</span>
      <select required value={value ?? ""} onChange={(e) => onChange(Number(e.target.value) || null)} className="input">
        <option value="" disabled>
          Choose a sport
        </option>
        {showType.sports.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <input type="hidden" name={name} value={picked?.name ?? ""} />
    </label>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs text-white">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** One crew's positions. `crew` is 1 or 2 when the game has two show types; the second crew's fields end in "2". */
function PositionPicker({
  showType,
  sport,
  format,
  level,
  away,
  allPositions,
  crew,
}: {
  showType: ShowTypeWithPositions;
  sport?: ShowTypeWithPositions["sports"][number];
  /** A Show Format (PCR-C): exactly these positions, instead of the usual ones. */
  format?: { name: string; positions: ShowTypeWithPositions["positions"] };
  /** The crew's Show Level, and the positions it takes away (they start unchecked). */
  level?: number | null;
  away?: Set<number>;
  allPositions: Position[];
  crew?: 1 | 2;
}) {
  const defaults = format?.positions ?? sport?.positions ?? showType.positions;
  const suffix = crew === 2 ? "2" : "";
  const [extra, setExtra] = useState<Position[]>([]);
  // Positions unchecked for this game.
  // A training show type starts with nothing checked: usually one training group at a time (Jake, 2026-10-14).
  // Observe and the like start unchecked too: they're added on select games.
  const [off, setOff] = useState<Set<number>>(
    () =>
      new Set(
        defaults
          .filter(
            (p) => isTrainingType(showType) || addedOnSelectGames({ name: p.positionName, someGames: p.someGames }) || !!away?.has(p.positionId),
          )
          .map((p) => p.positionId),
      ),
  );
  const listed = [...defaults.map((p) => ({ id: p.positionId, name: p.positionName, count: p.count })), ...extra.map((p) => ({ ...p, count: 1 }))];
  const others = allPositions.filter((p) => !listed.some((l) => l.id === p.id));
  const allOff = listed.length > 0 && listed.every((p) => off.has(p.id));

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        {crew && (
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            {crew === 1 ? "First crew (listed first)" : "Second crew (listed after)"}
          </p>
        )}
        {listed.length > 0 && (
          <button
            type="button"
            onClick={() => setOff(allOff ? new Set() : new Set(listed.map((p) => p.id)))}
            className="ml-auto text-sm font-medium text-brand hover:underline"
          >
            {allOff ? "Select all" : "Deselect all"}
          </button>
        )}
      </div>
      <p className="mb-3 flex items-center gap-2 text-sm text-slate-600">
        <span className={`h-2 w-2 rounded-full ${showColor(showType.color).dot}`} />
        {format
          ? `${format.name} crew${sport ? ` for ${sport.name}` : ""}: just these positions. Uncheck any this game doesn't need.`
          : sport
            ? `${showType.name} positions for ${sport.name}. Uncheck any this game doesn't need.`
            : showType.positions.length
              ? isTrainingType(showType)
                ? `${showType.name} groups. Check the ones you're scheduling.`
                : `${showType.name} positions. Uncheck any this game doesn't need.`
              : `${showType.name} has no positions set up yet. Add them below, or set defaults under Staff › Show Types.`}
      </p>
      {level != null && (
        <p className="-mt-2 mb-3 text-xs text-slate-500">
          {(() => {
            const names = defaults.filter((p) => away?.has(p.positionId)).map((p) => p.positionName);
            return names.length ? `Level ${level} takes away ${names.join(", ")}, so they start unchecked.` : `Level ${level} keeps every position.`;
          })()}
        </p>
      )}
      <ul className="grid gap-2 sm:grid-cols-2">
        {listed.map((p) => (
          <PositionRow
            key={p.id}
            position={p}
            suffix={suffix}
            on={!off.has(p.id)}
            setOn={(on) =>
              setOff((o) => {
                const next = new Set(o);
                if (on) next.delete(p.id);
                else next.add(p.id);
                return next;
              })
            }
          />
        ))}
      </ul>
      {others.length > 0 && (
        <select
          className="input mt-3 w-auto"
          value=""
          aria-label="Add another position"
          onChange={(e) => {
            const pick = others.find((p) => p.id === Number(e.target.value));
            if (pick) setExtra((x) => [...x, pick]);
          }}
        >
          <option value="">+ Add another position</option>
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function PositionRow({
  position,
  suffix,
  on,
  setOn,
}: {
  position: { id: number; name: string; count: number };
  suffix: string;
  on: boolean;
  setOn: (on: boolean) => void;
}) {
  return (
    <li
      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${
        on ? "border-brand bg-brand-light" : "border-slate-200 bg-white text-slate-500"
      }`}
    >
      <label className="flex flex-1 cursor-pointer items-center gap-2">
        <input type="checkbox" name={`pos${suffix}-${position.id}`} checked={on} onChange={(e) => setOn(e.target.checked)} className="accent-brand" />
        {position.name}
      </label>
      <label className="flex items-center gap-1 text-xs text-slate-500">
        ×
        <input
          type="number"
          name={`count${suffix}-${position.id}`}
          min={1}
          max={30}
          defaultValue={position.count}
          disabled={!on}
          className="w-14 rounded-md border border-slate-300 bg-white px-1 py-0.5 text-right text-sm text-slate-900 disabled:opacity-40"
          aria-label={`How many ${position.name}`}
        />
      </label>
    </li>
  );
}
