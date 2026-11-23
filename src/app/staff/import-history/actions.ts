"use server";

import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db";
import { shifts, workHistory } from "@/db/schema";
import { checkAchievements } from "@/lib/achievements";
import { audit } from "@/lib/audit";
import { departmentForNew, inDepartment } from "@/lib/department";
import { listPeople, listPositions, listShowTypes } from "@/lib/data";
import {
  columnLetter,
  findHeader,
  HISTORY_FIELDS,
  planHistory,
  type FieldKey,
  type HistoryProblem,
  type Mapping,
  type Unmatched,
} from "@/lib/history-import";
import { requireRole } from "@/lib/permissions";
import { readGrid } from "@/lib/staff-import";
import { nowLocal } from "@/lib/time";

/** Work History files can hold years of everyone's shifts, so they're allowed to be bigger than other imports. */
const LIMITS = { bytes: 10 * 1024 * 1024, rows: 50_000 };

export type HistoryImportResult = {
  error?: string;
  /** Set once the shifts were added; otherwise this is the check before it. */
  done?: boolean;
  file?: string;
  /** The file's columns ("B · Start Time"), and which column each field reads from. */
  columns: string[];
  mapping: Partial<Record<FieldKey, number>>;
  ready: number;
  hours: number;
  people: number;
  /** In the file twice, or imported before. */
  duplicates: number;
  /** Already on the CallTime schedule for that person at that start time. */
  inCallTime: number;
  /** One-employee imports: rows for other people, left out. */
  otherPeople: number;
  /** Rows for names the administrator chose to skip. */
  skipped: number;
  problems: HistoryProblem[];
  unmatched: Unmatched[];
  sample: { line: number; name: string; when: string; hours: number; position: string; title: string }[];
} | null;

const EMPTY = {
  columns: [],
  mapping: {},
  ready: 0,
  hours: 0,
  people: 0,
  duplicates: 0,
  inCallTime: 0,
  otherPeople: 0,
  skipped: 0,
  problems: [],
  unmatched: [],
  sample: [],
};

/**
 * Staff › Import Work History (Jake, 2026-11-23): checks a Humanity export (or any sheet of shifts), then
 * (with confirm) adds the shifts to each person's Work History. One file for everyone, or one person's file.
 * Shifts already imported, or already on the CallTime schedule, are left out, so a file can be imported again.
 * Nothing here touches the schedule, payroll, the time clock or notifications.
 */
export async function importWorkHistory(_prev: HistoryImportResult, form: FormData): Promise<HistoryImportResult> {
  const me = await requireRole("admin");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ...EMPTY, error: "Choose a file." };
  const grid = await readGrid(file, LIMITS);
  if ("error" in grid) return { ...EMPTY, error: grid.error };
  const header = findHeader(grid);
  if (!header) return { ...EMPTY, error: "No header row found. The first row should name the columns, like Employee, Date, Start, End, Position." };

  // The administrator's column choices, once they've seen the first check; until then, by header name.
  let mapping: Mapping = header.mapping;
  if (form.has("mapped")) {
    mapping = {};
    for (const f of HISTORY_FIELDS) {
      const v = form.get(`map_${f.key}`);
      const j = v === null || v === "" ? NaN : Number(v);
      if (Number.isInteger(j) && j >= 0 && j < header.headers.length) mapping[f.key] = j;
    }
  }
  const columns = header.headers.map((h, j) => `${columnLetter(j)} · ${h}`);
  const base = { ...EMPTY, file: file.name, columns, mapping };
  if (mapping.date == null && mapping.start == null)
    return { ...base, error: "Pick the column with each shift's date (or its start date and time)." };

  const forPersonId = Number(form.get("personId")) || null;
  const picks: Record<string, number> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("pick_") && v !== "") picks[k.slice(5)] = Number(v) || 0;

  const [people, positions, showTypes] = await Promise.all([listPeople({ includeInactive: true }), listPositions(), listShowTypes()]);
  if (forPersonId && !people.some((p) => p.id === forPersonId)) return { ...base, error: "That employee isn't on staff here." };
  const plan = planHistory(grid, { headerAt: header.at, mapping, people, positions, showTypes, forPersonId, picks });

  // Leave out what's in the file twice, what was imported before, and what's already on CallTime's schedule.
  const db = await getDb();
  const ids = [...new Set(plan.rows.map((r) => r.personId))];
  const [imported, scheduled] = ids.length
    ? await Promise.all([
        db
          .select({ personId: workHistory.personId, key: workHistory.dedupeKey })
          .from(workHistory)
          .where(and(inArray(workHistory.personId, ids), await inDepartment(workHistory.departmentId))),
        db
          .select({ personId: shifts.personId, startsAt: shifts.startsAt })
          .from(shifts)
          .where(and(inArray(shifts.personId, ids), isNotNull(shifts.personId))),
      ])
    : [[], []];
  const seen = new Set(imported.map((r) => `${r.personId}|${r.key}`));
  const onSchedule = new Set(scheduled.map((s) => `${s.personId}|${s.startsAt.slice(0, 16)}`));
  let duplicates = 0;
  let inCallTime = 0;
  const rows = plan.rows.filter((r) => {
    const key = `${r.personId}|${r.dedupeKey}`;
    if (seen.has(key)) return void duplicates++;
    seen.add(key);
    if (r.startsAt && onSchedule.has(`${r.personId}|${r.startsAt.slice(0, 16)}`)) return void inCallTime++;
    return true;
  });

  const nameOf = new Map(people.map((p) => [p.id, `${p.firstName} ${p.lastName}`]));
  const minutes = rows.reduce((n, r) => n + r.minutes, 0);
  const result = {
    ...base,
    ready: rows.length,
    hours: Math.round((minutes / 60) * 10) / 10,
    people: new Set(rows.map((r) => r.personId)).size,
    duplicates,
    inCallTime,
    otherPeople: plan.otherPeople,
    skipped: plan.skippedByPick,
    problems: plan.problems,
    unmatched: plan.unmatched,
    sample: rows.slice(0, 8).map((r) => ({
      line: r.line,
      name: nameOf.get(r.personId) ?? "",
      when: r.startsAt ? `${r.day} ${r.startsAt.slice(11, 16)}${r.endsAt ? `–${r.endsAt.slice(11, 16)}` : ""}` : r.day,
      hours: Math.round((r.minutes / 60) * 100) / 100,
      position: r.positionName,
      title: r.title || r.location,
    })),
  };
  if (form.get("confirm") !== "1" || !rows.length) return result;

  const batch = `${nowLocal()}#${randomUUID().slice(0, 8)}`;
  const departmentId = await departmentForNew();
  const importedAt = nowLocal();
  let added = 0;
  await db.transaction(async (tx) => {
    for (let i = 0; i < rows.length; i += 500) {
      const done = await tx
        .insert(workHistory)
        .values(
          rows.slice(i, i + 500).map((r) => ({
            departmentId,
            personId: r.personId,
            day: r.day,
            startsAt: r.startsAt,
            endsAt: r.endsAt,
            minutes: r.minutes,
            positionName: r.positionName,
            positionId: r.positionId,
            showTypeName: r.showTypeName,
            showTypeId: r.showTypeId,
            title: r.title,
            location: r.location,
            notes: r.notes,
            batch,
            dedupeKey: r.dedupeKey,
            importedAt,
            importedById: me.id,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: workHistory.id });
      added += done.length;
    }
  });
  const who = forPersonId ? `${nameOf.get(forPersonId)}'s` : `${result.people} people's`;
  await audit(
    "history.imported",
    `Imported ${added} past ${added === 1 ? "shift" : "shifts"} (${result.hours} hours) into ${who} Work History from ${file.name}.`,
    {
      personId: forPersonId,
    },
  );
  // Achievements the history earns are given quietly: no notices for work done long ago.
  await checkAchievements({ force: true, quiet: true }).catch((e) => console.error("Achievements failed:", e));
  revalidatePath("/staff", "layout");
  revalidatePath("/profile");
  return { ...result, ready: added, done: true };
}

/** Undoes one import: its shifts come off everyone's Work History. Achievements already given stay. */
export async function undoHistoryImport(form: FormData) {
  await requireRole("admin");
  const batch = String(form.get("batch") ?? "");
  if (!batch) return;
  const db = await getDb();
  const gone = await db
    .delete(workHistory)
    .where(and(eq(workHistory.batch, batch), await inDepartment(workHistory.departmentId)))
    .returning({ id: workHistory.id });
  if (gone.length)
    await audit("history.undone", `Undid a Work History import: ${gone.length} past ${gone.length === 1 ? "shift" : "shifts"} removed.`);
  revalidatePath("/staff", "layout");
  revalidatePath("/profile");
}
