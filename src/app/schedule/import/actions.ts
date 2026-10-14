"use server";

import { eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { events, positions, shifts, showTypePositions } from "@/db/schema";
import { audit } from "@/lib/audit";
import { listShowTypes } from "@/lib/data";
import { planGames, type GameProblem } from "@/lib/game-import";
import { addedOnSelectGames } from "@/lib/positions";
import { canManageGames, requireRole } from "@/lib/permissions";
import { readGrid } from "@/lib/staff-import";
import { formatShortDay, formatTime } from "@/lib/time";

export type GameImportResult = {
  error?: string;
  /** Set when the games were added; otherwise this is the check before it. */
  done?: boolean;
  file?: string;
  adding: number;
  problems: GameProblem[];
  /** Rows already on the schedule (same name and call time), left out. */
  skipped: GameProblem[];
  sample: { line: number; title: string; when: string; showType: string; spots: number }[];
} | null;

/**
 * Schedule › Tools › Import games: checks a CSV or Excel file of games, then
 * (with confirm) adds them all, each with its show type's usual positions.
 * Games already on the schedule, by name and call time, are left out, so the
 * same file can be imported again after adding rows.
 */
export async function importGames(_prev: GameImportResult, form: FormData): Promise<GameImportResult> {
  const viewer = await requireRole("scheduler");
  const empty = { adding: 0, problems: [], skipped: [], sample: [] };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ...empty, error: "Choose a file." };
  const grid = await readGrid(file);
  if ("error" in grid) return { ...empty, error: grid.error };
  const showTypes = (await listShowTypes()).filter((t) => canManageGames(viewer, t.id));
  if (!showTypes.length) return { ...empty, error: "You don't schedule games for any show type." };
  const plan = planGames(grid, showTypes);
  if ("error" in plan) return { ...empty, error: plan.error };

  const db = await getDb();
  const [existing, needs] = await Promise.all([
    plan.games.length
      ? db
          .select({ title: events.title, callTime: events.callTime })
          .from(events)
          .where(inArray(events.callTime, [...new Set(plan.games.map((g) => g.callTime))]))
      : [],
    db
      .select({
        showTypeId: showTypePositions.showTypeId,
        positionId: showTypePositions.positionId,
        count: showTypePositions.count,
        name: positions.name,
      })
      .from(showTypePositions)
      .innerJoin(positions, eq(positions.id, showTypePositions.positionId)),
  ]);
  const key = (title: string, callTime: string) => `${title.toLowerCase()}|${callTime}`;
  const already = new Set(existing.map((e) => key(e.title, e.callTime)));
  const skipped: GameProblem[] = [];
  const seen = new Set<string>();
  const games = plan.games.filter((g) => {
    const k = key(g.title, g.callTime);
    if (already.has(k) || seen.has(k)) {
      skipped.push({ line: g.line, name: g.title, message: already.has(k) ? "Already on the schedule." : "Listed twice in the file." });
      return false;
    }
    seen.add(k);
    return true;
  });
  // Observe and the like are added on select games, so imports leave them off (Jake, 2026-10-14).
  const spotsFor = (showTypeId: number) => needs.filter((n) => n.showTypeId === showTypeId && !addedOnSelectGames(n.name));
  const summary = {
    file: file.name,
    adding: games.length,
    problems: plan.problems,
    skipped,
    sample: games.slice(0, 200).map((g) => ({
      line: g.line,
      title: g.title,
      when: `${formatShortDay(g.callTime)}, ${formatTime(g.callTime)} – ${formatTime(g.endsAt)}`,
      showType: g.showTypeName,
      spots: spotsFor(g.showTypeId).reduce((n, p) => n + p.count, 0),
    })),
  };
  if (form.get("confirm") !== "1" || !games.length) return summary;

  // Every game in the file goes in together, or none do.
  await db.transaction(async (tx) => {
    for (const { line, showTypeName, ...g } of games) {
      void line;
      void showTypeName;
      const [{ id: eventId }] = await tx.insert(events).values(g).returning({ id: events.id });
      const rows = spotsFor(g.showTypeId).flatMap((p) =>
        Array.from({ length: p.count }, () => ({ eventId, positionId: p.positionId, startsAt: g.callTime, endsAt: g.endsAt })),
      );
      if (rows.length) await tx.insert(shifts).values(rows);
    }
  });
  await audit("games.imported", `Imported ${games.length} ${games.length === 1 ? "game" : "games"} from ${file.name}.`);
  revalidatePath("/", "layout");
  return { ...summary, done: true };
}
