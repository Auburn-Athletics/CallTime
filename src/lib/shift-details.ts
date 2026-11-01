import { asc, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { eventShiftDetails, shiftDetailTemplates } from "@/db/schema";
import { sportOf } from "@/lib/matchup-sports";

// Shift Details (Jake, 2026-10-30): the box beside Matchup Preview on an employee's upcoming shifts says
// where to start, whether the event needs a pass, and the dress code. Admins set them per show type in
// Admin settings › Shift Details; a template for one sport wins over the show type's own, field by field.

export type ShiftDetailTemplate = typeof shiftDetailTemplates.$inferSelect;
export type ShiftDetails = { startAt: string; pass: "yes" | "no" | ""; passNote: string; dressCode: string; sport: string };

/** Shift Details typed on one game (Jake, 2026-11-01): a filled-in field wins over the templates. */
export type GameShiftDetails = typeof eventShiftDetails.$inferSelect;

/** The one-game Shift Details for these games, by event id. */
export async function gameShiftDetails(eventIds: number[]): Promise<Map<number, GameShiftDetails>> {
  if (!eventIds.length) return new Map();
  const db = await getDb();
  const rows = await db
    .select()
    .from(eventShiftDetails)
    .where(inArray(eventShiftDetails.eventId, [...new Set(eventIds)]));
  return new Map(rows.map((r) => [r.eventId, r]));
}

export async function listShiftDetailTemplates(): Promise<ShiftDetailTemplate[]> {
  const db = await getDb();
  return db.select().from(shiftDetailTemplates).orderBy(asc(shiftDetailTemplates.showTypeId), asc(shiftDetailTemplates.sport));
}

const same = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether a game is this sport: its Sport field, else the sport its title names. */
function isSport(sport: string, game: { sport?: string | null; title: string; showTypeName?: string | null }) {
  if (game.sport?.trim()) return same(sport, game.sport);
  return new RegExp(`\\b${escape(sport.trim())}\\b`, "i").test(game.title) || same(sport, sportOf(game)?.label);
}

/** The details for one shift's game, or null when its show type has none set. */
export function shiftDetailsFor(
  templates: ShiftDetailTemplate[],
  game: { showTypeId: number | null; sport?: string | null; title: string; showTypeName?: string | null },
  only?: GameShiftDetails | null,
): ShiftDetails | null {
  const t = templateDetails(templates, game);
  if (!only) return t;
  // This game's own details win, field by field (Jake, 2026-11-01).
  const pass = only.pass === "yes" || only.pass === "no" ? only.pass : (t?.pass ?? "");
  const out: ShiftDetails = {
    startAt: only.startAt.trim() || t?.startAt || "",
    pass,
    // A template's pass note only exists when its pass is required, so a game that turns a pass on with no note of its own shows none.
    passNote: pass !== "yes" ? "" : only.passNote.trim() || t?.passNote || "",
    dressCode: only.dressCode.trim() || t?.dressCode || "",
    sport: t?.sport ?? "",
  };
  return out.startAt || out.pass || out.passNote || out.dressCode ? out : null;
}

function templateDetails(
  templates: ShiftDetailTemplate[],
  game: { showTypeId: number | null; sport?: string | null; title: string; showTypeName?: string | null },
): ShiftDetails | null {
  if (!game.showTypeId) return null;
  const mine = templates.filter((t) => t.showTypeId === game.showTypeId);
  const forSport = mine.find((t) => t.sport.trim() && isSport(t.sport, game));
  const base = mine.find((t) => !t.sport.trim());
  const pick = (k: "startAt" | "pass" | "passNote" | "dressCode") => (forSport?.[k].trim() || base?.[k].trim()) ?? "";
  const pass = pick("pass") === "yes" ? "yes" : pick("pass") === "no" ? "no" : "";
  const out: ShiftDetails = {
    startAt: pick("startAt"),
    pass,
    // Pass details only show when a pass is required (Jake, 2026-10-30). A sport that sets its own
    // pass answer keeps its own note too.
    passNote: pass !== "yes" ? "" : forSport?.pass ? forSport.passNote.trim() : pick("passNote"),
    dressCode: pick("dressCode"),
    sport: forSport?.sport ?? "",
  };
  return out.startAt || out.pass || out.passNote || out.dressCode ? out : null;
}
