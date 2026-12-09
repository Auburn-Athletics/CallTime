"use server";

import { and, eq, gte, inArray, isNull, lt, or } from "drizzle-orm";
import { inDepartment, peopleInDepartment } from "@/lib/department";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { events, people, positions, seasonTemplates, shifts, showTypePositions, showTypeSportPositions, showTypeSports } from "@/db/schema";
import { audit } from "@/lib/audit";
import { activeCallRules, listShowTypes, showFormats, showLevels } from "@/lib/data";
import { formatsFor, pickedFormat, type ShowFormat } from "@/lib/show-formats";
import { levelsOf, takenAway } from "@/lib/show-levels";
import { crewCallTimes } from "@/lib/call-rules";
import { gameNameWithSport, planGames, type GameProblem } from "@/lib/game-import";
import { addedOnSelectGames } from "@/lib/positions";
import { canManageGames, canSchedule, requireRole, type Viewer } from "@/lib/permissions";
import { gameKey, isScheduleFile, isTrainingType, planSchedule, type ShiftDraft } from "@/lib/schedule-import";
import { MAX_IMPORT_BYTES, readGrid } from "@/lib/staff-import";
import { applySeasonTemplate, calendarToGrid } from "@/lib/season-import";
import { addDays, formatShortDay, formatTime, nowLocal, zone } from "@/lib/time";
import type { Cell } from "@/lib/staff-import";

export type GameImportResult = {
  error?: string;
  /** A list of games, or a whole schedule with one row per shift (it has a Position column). */
  kind?: "games" | "schedule";
  /** Set when the games were added; otherwise this is the check before it. */
  done?: boolean;
  file?: string;
  adding: number;
  problems: GameProblem[];
  /** Rows already on the schedule (same name and call time), left out. */
  skipped: GameProblem[];
  sample: { line: number; title: string; when: string; showType: string; spots: number; people?: number; isNew?: boolean }[];
  /** Schedule files: shifts added or filled, and how many of them have someone on them. */
  shifts?: number;
  people?: number;
  /** Empty spots added on new games for the show type's positions the file left out. */
  emptySpots?: number;
} | null;

/**
 * Schedule › Tools › Import Schedule with a list of games: checks a CSV or Excel file, then
 * (with confirm) adds them all, each with its show type's usual positions.
 * Games already on the schedule, by name and call time, are left out, so the
 * same file can be imported again after adding rows.
 */
export async function importGames(_prev: GameImportResult, form: FormData): Promise<GameImportResult> {
  // Import Schedule is for administrators (Dec 1 list, Jake).
  const viewer = await requireRole("admin");
  const empty = { adding: 0, problems: [], skipped: [], sample: [] };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ...empty, error: "Choose a file." };
  const templateId = Number(form.get("templateId")) || null;
  const isCalendar = file.name.toLowerCase().endsWith(".ics");
  if (isCalendar && !templateId) return { ...empty, error: "A calendar file (.ics) needs a season template. Pick one above." };
  if (isCalendar && file.size > MAX_IMPORT_BYTES) return { ...empty, error: "That file is over 2 MB." };
  let grid = isCalendar ? calendarToGrid(await file.text(), zone()) : await readGrid(file);
  if ("error" in grid) return { ...empty, error: grid.error };
  if (!templateId && isScheduleFile(grid)) return importSchedule(viewer, grid, file.name, form.get("confirm") === "1");
  const allTypes = await listShowTypes();
  const showTypes = allTypes.filter((t) => canManageGames(viewer, t.id));
  if (!showTypes.length) return { ...empty, error: "You don't schedule games for any show type." };

  // Season Templates (Jake, 2026-11-20): a file of dates, opponents and start times, with the template filling in the rest.
  const fromTemplate: GameProblem[] = [];
  const awaySkipped: GameProblem[] = [];
  if (templateId) {
    const [t] = await (await getDb()).select().from(seasonTemplates).where(eq(seasonTemplates.id, templateId));
    const type = t && allTypes.find((x) => x.id === t.showTypeId);
    if (!t || !type) return { ...empty, error: "That season template no longer exists." };
    const season = applySeasonTemplate(
      grid,
      {
        ...t,
        showTypeName: type.name,
        showTypeName2: allTypes.find((x) => x.id === t.showTypeId2)?.name ?? null,
      },
      nowLocal().slice(0, 10),
    );
    if ("error" in season) return { ...empty, error: season.error };
    grid = season.grid;
    fromTemplate.push(...season.problems);
    awaySkipped.push(...season.skipped);
  }
  const plan = planGames(grid, showTypes);
  if ("error" in plan) return { ...empty, error: plan.error };
  plan.problems.unshift(...fromTemplate);

  const db = await getDb();
  const [existing, needs, sportNeeds, levels, formats] = await Promise.all([
    plan.games.length
      ? db
          .select({ title: events.title, callTime: events.callTime, startsAt: events.startsAt })
          .from(events)
          .where(
            and(
              // By start time too: the Call Time Rules can give a game an earlier call than the file's.
              or(
                inArray(events.callTime, [...new Set(plan.games.map((g) => g.callTime))]),
                inArray(events.startsAt, [...new Set(plan.games.filter((g) => g.startsAt > g.callTime).map((g) => g.startsAt))]),
              ),
              await inDepartment(events.departmentId),
            ),
          )
      : [],
    db
      .select({
        showTypeId: showTypePositions.showTypeId,
        positionId: showTypePositions.positionId,
        count: showTypePositions.count,
        name: positions.name,
        someGames: positions.someGames,
      })
      .from(showTypePositions)
      .innerJoin(positions, eq(positions.id, showTypePositions.positionId)),
    // A show type with sports (videoboard, Jake 2026-10-29) uses the Sport column's positions.
    db
      .select({
        showTypeId: showTypeSports.showTypeId,
        sport: showTypeSports.name,
        positionId: showTypeSportPositions.positionId,
        count: showTypeSportPositions.count,
        name: positions.name,
      })
      .from(showTypeSportPositions)
      .innerJoin(showTypeSports, eq(showTypeSports.id, showTypeSportPositions.sportId))
      .innerJoin(positions, eq(positions.id, showTypeSportPositions.positionId)),
    showLevels(),
    showFormats(),
  ]);
  const key = (title: string, callTime: string) => `${title.toLowerCase()}|${callTime}`;
  const already = new Set(
    existing.flatMap((e) => [key(e.title, e.callTime), ...(e.startsAt > e.callTime ? [key(e.title, `on air ${e.startsAt}`)] : [])]),
  );
  const skipped: GameProblem[] = [...awaySkipped];
  const seen = new Set<string>();
  // A show type with sports (videoboard) needs the game's sport, so its crew isn't every position (Jake, 2026-10-29).
  const sportsOf = (showTypeId: number) => [...new Set(sportNeeds.filter((n) => n.showTypeId === showTypeId).map((n) => n.sport))];
  // The level a crew gets: the file's when its show type has that level, otherwise the show type's starting level.
  const levelOfGame = (showTypeId: number, level: number | null) => {
    const l = levelsOf(levels, showTypeId);
    if (!l) return null;
    return level != null && level >= 1 && level <= l.levels.length ? level : l.defaultLevel;
  };
  // The format a crew uses: the file's when its show type offers it for the game's sport, otherwise the usual crew.
  const formatOfGame = (showTypeId: number, g: { format: string | null; sport: string | null }): ShowFormat | null =>
    pickedFormat(formats, showTypeId, g.sport, sportsOf(showTypeId).length > 0, g.format);
  const games = plan.games.filter((g) => {
    for (const t of [g.showTypeId, g.showTypeId2]) {
      const list = t ? sportsOf(t) : [];
      if (list.length && !list.some((x) => x.toLowerCase() === (g.sport ?? "").toLowerCase())) {
        const name = t === g.showTypeId ? g.showTypeName : g.showTypeName2;
        plan.problems.push({
          line: g.line,
          name: g.title,
          message: g.sport
            ? `${name} has no sport called "${g.sport}". Use one of: ${list.join(", ")}.`
            : `${name} needs a Sport column: ${list.join(", ")}.`,
        });
        return false;
      }
    }
    // Show Levels and Show Formats (Jake, 2026-11-26): a level or format in the file goes on each crew whose show type
    // has it (a linear crew's level, a digital crew's PCR-C), and has to fit at least one of them.
    const crews = [g.showTypeId, g.showTypeId2].filter((t): t is number => t != null);
    const names = crews.map((t) => (t === g.showTypeId ? g.showTypeName : g.showTypeName2)).join(" or ");
    if (g.level != null && !crews.some((t) => levelOfGame(t, g.level) === g.level)) {
      const most = Math.max(0, ...crews.map((t) => levelsOf(levels, t)?.levels.length ?? 0));
      plan.problems.push({
        line: g.line,
        name: g.title,
        message: most ? `${names} only has Level 1 to Level ${most}.` : `${names} doesn't use Show Levels. Leave Show Level blank.`,
      });
      return false;
    }
    if (g.format && !crews.some((t) => formatOfGame(t, g))) {
      const offered = [...new Set(crews.flatMap((t) => formatsFor(formats, t, g.sport, sportsOf(t).length > 0).map((f) => f.name)))];
      plan.problems.push({
        line: g.line,
        name: g.title,
        message: offered.length
          ? `${names} has no show format called "${g.format}"${g.sport ? ` for ${g.sport}` : ""}. Use Usual or ${offered.join(", ")}.`
          : `${names} has no show format "${g.format}"${g.sport ? ` for ${g.sport}` : ""}. Leave Show Format blank or Usual.`,
      });
      return false;
    }
    // Sport in the name (Jake, 2026-12-09): a game on a show type with sports is named "<Sport> vs <Game>", using the
    // sport's own spelling. A game already on the schedule under the plain name still counts as the same game.
    const plain = g.title;
    const sportName = [g.showTypeId, g.showTypeId2]
      .flatMap((t) => (t ? sportsOf(t) : []))
      .find((x) => x.toLowerCase() === (g.sport ?? "").toLowerCase());
    if (sportName) g.title = gameNameWithSport(g.title, sportName);
    const k = key(g.title, g.callTime);
    const onAirKey = g.startsAt > g.callTime ? key(g.title, `on air ${g.startsAt}`) : null;
    const plainOnAir = g.startsAt > g.callTime ? key(plain, `on air ${g.startsAt}`) : null;
    const onSchedule =
      already.has(k) || (!!onAirKey && already.has(onAirKey)) || already.has(key(plain, g.callTime)) || (!!plainOnAir && already.has(plainOnAir));
    if (onSchedule || seen.has(k)) {
      skipped.push({ line: g.line, name: g.title, message: onSchedule ? "Already on the schedule." : "Listed twice in the file." });
      return false;
    }
    seen.add(k);
    return true;
  });
  // Show Levels (Jake, 2026-11-26): an imported linear game gets the file's Show Level, or its show type's starting level,
  // without the positions that level takes away. The level can be changed on the game after.
  // A Show Format (like PCR-C) is exactly its own positions instead.
  // Observe and the like are added on select games, so imports leave them off (Jake, 2026-10-14).
  const spotsFor = (showTypeId: number, g: { sport: string | null; level: number | null; format: string | null }) => {
    const away = takenAway(levels, showTypeId, levelOfGame(showTypeId, g.level));
    const format = formatOfGame(showTypeId, g);
    if (format) return format.positions.filter((p) => !away.has(p.positionId));
    const bySport = sportNeeds.filter((n) => n.showTypeId === showTypeId && n.sport.toLowerCase() === (g.sport ?? "").toLowerCase());
    return (sportsOf(showTypeId).length ? bySport : needs.filter((n) => n.showTypeId === showTypeId)).filter(
      (n) => !addedOnSelectGames(n) && !away.has(n.positionId),
    );
  };
  const spotsOf = (g: (typeof games)[number]) =>
    [g.showTypeId, g.showTypeId2].reduce<number>((n, t) => n + (t ? spotsFor(t, g).reduce((m, p) => m + p.count, 0) : 0), 0);
  const summary = {
    kind: "games" as const,
    file: file.name,
    adding: games.length,
    problems: plan.problems,
    skipped,
    sample: games.slice(0, 200).map((g) => ({
      line: g.line,
      title: g.title,
      when: `${formatShortDay(g.callTime)}, ${formatTime(g.callTime)} – ${formatTime(g.endsAt)}`,
      showType: g.showTypeName2 ? `${g.showTypeName} + ${g.showTypeName2}` : g.showTypeName,
      spots: spotsOf(g),
    })),
  };
  if (form.get("confirm") !== "1" || !games.length) return summary;

  // Call Time Rules (Jake, 2026-11-24): a game with a start time (on air) gets each position's call from the rules.
  const rules = await activeCallRules();
  // Every game in the file goes in together, or none do.
  await db.transaction(async (tx) => {
    for (const { line, showTypeName, showTypeId2, showTypeName2, level, format, ...g } of games) {
      void line;
      void showTypeName;
      void showTypeName2;
      const picks = { sport: g.sport, level, format };
      // A second show type is a second crew on the same game, linked by groupId like New Game's (first crew first).
      let groupId: number | null = null;
      for (const showTypeId of showTypeId2 ? [g.showTypeId, showTypeId2] : [g.showTypeId]) {
        const spots = spotsFor(showTypeId, picks);
        const calls =
          rules.length && g.startsAt > g.callTime
            ? crewCallTimes(
                rules,
                { showTypeId, sport: g.sport, startsAt: g.startsAt },
                spots.map((p) => p.positionId),
                g.callTime,
              )
            : null;
        const [{ id: eventId }]: { id: number }[] = await tx
          .insert(events)
          .values({
            ...g,
            showTypeId,
            groupId,
            callTime: calls?.callTime ?? g.callTime,
            showLevel: levelOfGame(showTypeId, level),
            showFormat: formatOfGame(showTypeId, picks)?.name ?? null,
          })
          .returning({ id: events.id });
        if (showTypeId2 && groupId == null) {
          groupId = eventId;
          await tx.update(events).set({ groupId }).where(eq(events.id, eventId));
        }
        const rows = spots.flatMap((p) =>
          Array.from({ length: p.count }, () => ({
            eventId,
            positionId: p.positionId,
            startsAt: calls ? calls.startOf(p.positionId) : g.callTime,
            endsAt: g.endsAt,
          })),
        );
        if (rows.length) await tx.insert(shifts).values(rows);
      }
    }
  });
  await audit("games.imported", `Imported ${games.length} ${games.length === 1 ? "game" : "games"} from ${file.name}.`);
  revalidatePath("/", "layout");
  return { ...summary, done: true };
}

/**
 * Schedule › Tools › Import Schedule with one row per shift (Jake, 2026-10-16),
 * e.g. a file from Export Schedule. Rows go onto the game with the same name,
 * date and show type, which is added when it isn't on the schedule yet. On a
 * game that's already there, someone already on that position is left alone,
 * an empty spot of the position is filled before a new one is added, and a
 * blank employee uses up an empty spot, so the same file can be imported
 * again. Everything comes in unpublished, for Publish to send out.
 */
async function importSchedule(viewer: Viewer, grid: Cell[][], fileName: string, confirm: boolean): Promise<GameImportResult> {
  const db = await getDb();
  const [showTypes, positionRows, crew, needs, sportNeeds] = await Promise.all([
    listShowTypes(),
    db
      .select({ id: positions.id, name: positions.name })
      .from(positions)
      .where(await inDepartment(positions.departmentId)),
    db
      .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, email: people.email })
      .from(people)
      .where(and(eq(people.approved, true), eq(people.active, true), isNull(people.removedAt), await peopleInDepartment(people.id))),
    db
      .select({
        showTypeId: showTypePositions.showTypeId,
        positionId: showTypePositions.positionId,
        count: showTypePositions.count,
        name: positions.name,
        someGames: positions.someGames,
      })
      .from(showTypePositions)
      .innerJoin(positions, eq(positions.id, showTypePositions.positionId)),
    db
      .select({
        showTypeId: showTypeSports.showTypeId,
        sport: showTypeSports.name,
        positionId: showTypeSportPositions.positionId,
        count: showTypeSportPositions.count,
        name: positions.name,
      })
      .from(showTypeSportPositions)
      .innerJoin(showTypeSports, eq(showTypeSports.id, showTypeSportPositions.sportId))
      .innerJoin(positions, eq(positions.id, showTypeSportPositions.positionId)),
  ]);
  const plan = planSchedule(grid, showTypes, positionRows, crew);
  const empty = { kind: "schedule" as const, file: fileName, adding: 0, problems: [], skipped: [], sample: [] };
  if ("error" in plan) return { ...empty, error: plan.error };
  const problems = [...plan.problems];
  const nope = (s: ShiftDraft, message: string) => problems.push({ line: s.line, name: s.title, message });
  const rows = plan.shifts.filter(
    (s) => canSchedule(viewer, s.showTypeId, s.positionId) || void nope(s, `You don't schedule ${s.positionName} on ${s.showTypeName}.`),
  );
  if (!rows.length) return { ...empty, problems };

  // The games already on the schedule on those days.
  const days = rows.map((r) => r.day).sort();
  const existing = await db
    .select({ id: events.id, title: events.title, callTime: events.callTime, showTypeId: events.showTypeId })
    .from(events)
    .where(
      and(
        gte(events.callTime, `${days[0]} 00:00:00`),
        lt(events.callTime, `${addDays(days.at(-1)!, 1)} 00:00:00`),
        await inDepartment(events.departmentId),
      ),
    );
  const gameFor = new Map(
    existing
      .filter((e) => e.showTypeId != null)
      .map((e) => {
        const training = isTrainingType(showTypes.find((t) => t.id === e.showTypeId));
        return [gameKey({ title: e.title, day: e.callTime.slice(0, 10), showTypeId: e.showTypeId!, sessionAt: training ? e.callTime : null }), e.id];
      }),
  );
  const onGames = gameFor.size
    ? await db
        .select({ id: shifts.id, eventId: shifts.eventId, positionId: shifts.positionId, personId: shifts.personId })
        .from(shifts)
        .where(inArray(shifts.eventId, [...gameFor.values()]))
    : [];

  type Game = { key: string; eventId: number | null; rows: ShiftDraft[]; add: ShiftDraft[]; fill: { id: number; row: ShiftDraft }[] };
  const games = new Map<string, Game>();
  const skipped: GameProblem[] = [];
  const used = new Set<number>();
  const seen = new Set<string>();
  for (const r of rows) {
    const key = gameKey(r);
    const eventId = gameFor.get(key) ?? null;
    if (eventId == null && !canManageGames(viewer, r.showTypeId)) {
      nope(r, `${r.title} isn't on the schedule, and you don't add ${r.showTypeName} games.`);
      continue;
    }
    const game = games.get(key) ?? { key, eventId, rows: [], add: [], fill: [] };
    games.set(key, game);
    const skip = (message: string) => skipped.push({ line: r.line, name: `${r.title}, ${r.positionName}`, message });
    if (r.personId) {
      const twice = `${key}|${r.positionId}|${r.personId}`;
      if (seen.has(twice)) {
        skip(`${r.personName} is listed twice.`);
        continue;
      }
      seen.add(twice);
      if (onGames.some((s) => s.eventId === eventId && s.positionId === r.positionId && s.personId === r.personId)) {
        skip(`${r.personName} is already on it.`);
        continue;
      }
    }
    game.rows.push(r);
    const spot = onGames.find((s) => s.eventId === eventId && s.positionId === r.positionId && s.personId == null && !used.has(s.id));
    if (spot) used.add(spot.id);
    if (spot && !r.personId) {
      game.rows.pop();
      skip("An empty spot is already there.");
    } else if (spot) game.fill.push({ id: spot.id, row: r });
    else game.add.push(r);
  }

  const list = [...games.values()].filter((g) => g.rows.length);
  const span = (g: Game) => ({
    callTime: g.rows.reduce((m, r) => (r.startsAt < m ? r.startsAt : m), g.rows[0].startsAt),
    endsAt: g.rows.reduce((m, r) => (r.endsAt > m ? r.endsAt : m), g.rows[0].endsAt),
  });
  // The usual positions of a new game: its sport's when the show type has sports (none when no sport is given).
  const usualFor = (showTypeId: number, sport: string | null) =>
    sportNeeds.some((n) => n.showTypeId === showTypeId)
      ? sportNeeds.filter((n) => n.showTypeId === showTypeId && n.sport.toLowerCase() === (sport ?? "").toLowerCase())
      : needs.filter((n) => n.showTypeId === showTypeId);
  // A new game still gets every usual position of its show type (Jake, 2026-10-16): the ones the file
  // leaves out are added as empty spots. Not trainings, which are one group at a time, and not
  // positions like Observe that are only added on select games.
  const extra = (g: Game) =>
    g.eventId != null || isTrainingType(showTypes.find((t) => t.id === g.rows[0].showTypeId))
      ? []
      : usualFor(g.rows[0].showTypeId, g.rows.find((r) => r.sport)?.sport ?? null)
          .filter((n) => !addedOnSelectGames(n))
          .flatMap((n) =>
            Array.from({ length: Math.max(0, n.count - g.rows.filter((r) => r.positionId === n.positionId).length) }, () => n.positionId),
          );
  const total = list.reduce((n, g) => n + g.rows.length, 0);
  const summary = {
    ...empty,
    adding: list.filter((g) => g.eventId == null).length,
    shifts: total,
    emptySpots: list.reduce((n, g) => n + extra(g).length, 0),
    people: list.reduce((n, g) => n + g.rows.filter((r) => r.personId).length, 0),
    problems,
    skipped,
    sample: list.slice(0, 200).map((g) => {
      const { callTime, endsAt } = span(g);
      return {
        line: g.rows[0].line,
        title: g.rows[0].title,
        when: `${formatShortDay(callTime)}, ${formatTime(callTime)} – ${formatTime(endsAt)}`,
        showType: g.rows[0].showTypeName,
        spots: g.rows.length + extra(g).length,
        people: g.rows.filter((r) => r.personId).length,
        isNew: g.eventId == null,
      };
    }),
  };
  if (!confirm || !total) return summary;

  // The whole file goes in together, or none of it does.
  await db.transaction(async (tx) => {
    // New games with the same name on the same day but another show type are one game with two crews,
    // linked by groupId like New Game's second show type (Jake, 2026-10-29).
    const crewOf = new Map<string, number>();
    for (const g of list) {
      let eventId = g.eventId;
      if (eventId == null) {
        const first = g.rows[0];
        const { callTime, endsAt } = span(g);
        const onAir = g.rows.find((r) => r.onAir)?.onAir;
        const same = `${first.title.toLowerCase()}|${callTime.slice(0, 10)}`;
        const groupId = crewOf.get(same) ?? null;
        [{ id: eventId }] = await tx
          .insert(events)
          .values({
            title: first.title,
            showTypeId: first.showTypeId,
            venue: g.rows.find((r) => r.venue)?.venue ?? null,
            sport: g.rows.find((r) => r.sport)?.sport ?? null,
            callTime,
            startsAt: onAir && onAir >= callTime && onAir <= endsAt ? onAir : callTime,
            endsAt,
            groupId,
          })
          .returning({ id: events.id });
        if (groupId == null) crewOf.set(same, eventId);
        else await tx.update(events).set({ groupId }).where(eq(events.id, groupId));
      }
      const shiftValues = (r: ShiftDraft) => ({
        personId: r.personId,
        status: r.personId ? ("confirmed" as const) : ("open" as const),
        startsAt: r.startsAt,
        endsAt: r.endsAt,
        pickup: r.pickup,
      });
      if (g.add.length) await tx.insert(shifts).values(g.add.map((r) => ({ eventId: eventId!, positionId: r.positionId, ...shiftValues(r) })));
      const open = extra(g);
      if (open.length) {
        const { callTime, endsAt } = span(g);
        await tx.insert(shifts).values(open.map((positionId) => ({ eventId: eventId!, positionId, startsAt: callTime, endsAt })));
      }
      for (const { id, row } of g.fill)
        await tx
          .update(shifts)
          .set({ ...shiftValues(row), seenAt: null, publishedAt: null })
          .where(eq(shifts.id, id));
    }
  });
  await audit(
    "schedule.imported",
    `Imported ${total} ${total === 1 ? "shift" : "shifts"} (${summary.adding} new ${summary.adding === 1 ? "game" : "games"}) from ${fileName}.`,
  );
  revalidatePath("/", "layout");
  return { ...summary, done: true };
}
