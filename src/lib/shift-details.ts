import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { shiftDetailTemplates } from "@/db/schema";
import { sportOf } from "@/lib/matchup-sports";

// Shift Details (Jake, 2026-10-30): the box beside Matchup Preview on an employee's upcoming shifts says
// where to start, whether the event needs a pass, and the dress code. Admins set them per show type in
// Admin settings › Shift Details; a template for one sport wins over the show type's own, field by field.

export type ShiftDetailTemplate = typeof shiftDetailTemplates.$inferSelect;
export type ShiftDetails = { startAt: string; pass: "yes" | "no" | ""; passNote: string; dressCode: string; sport: string };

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
