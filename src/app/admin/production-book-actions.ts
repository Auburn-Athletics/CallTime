"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { positions, productionBooks } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getEvent, getEventGroup } from "@/lib/data";
import { departmentForNew, inDepartment } from "@/lib/department";
import { features } from "@/lib/features";
import { canManageGames, requireRole, viewer } from "@/lib/permissions";
import { readProductionBook, sameTeam } from "@/lib/production-book";
import { bookKeyOf, isKind, kindsSettingKey } from "@/lib/production-books";
import { setSettings } from "@/lib/settings";

// Production Books (Jake, 2026-12-09): an administrator, or a scheduler for that show, uploads the game's production
// book (.xlsx) on the game page. It's read once and the file is not kept.

export type BookResult = { error?: string; ok?: string; warn?: string } | null;

const MAX_BYTES = 10 * 1024 * 1024;

/** Reads and attaches a book to a game. A book for a different opponent asks first (`force` is the "Attach Anyway" button). */
export async function uploadProductionBook(_prev: BookResult, form: FormData): Promise<NonNullable<BookResult>> {
  if (!features().productionBooks) return { error: "Production Books is turned off." };
  const me = await viewer();
  const opened = await getEvent(Number(form.get("eventId")));
  if (!me || !opened) return { error: "That game wasn't found." };
  const crews = await getEventGroup(opened);
  if (!crews.every((c) => canManageGames(me, c.showTypeId))) return { error: "You can add a production book to games you schedule." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the production book (.xlsx) first." };
  if (file.size > MAX_BYTES) return { error: "That file is over 10 MB. Save a copy without extra pictures and try again." };
  const read = await readProductionBook(file.name, new Uint8Array(await file.arrayBuffer()));
  if (read.error !== undefined) return { error: read.error };
  const game = crews[0];
  if (game.opponent && !sameTeam(read.book.awayTeam, game.opponent) && form.get("force") !== "1") {
    return { warn: `This book says the Away Team is ${read.book.awayTeam}, but the game is against ${game.opponent}.` };
  }
  const db = await getDb();
  const values = {
    awayTeam: read.book.awayTeam.slice(0, 120),
    sport: read.book.sport.slice(0, 60),
    sourceName: file.name.slice(0, 200),
    data: JSON.stringify(read.book),
    uploadedAt: new Date().toISOString(),
    uploadedById: me.id,
  };
  await db
    .insert(productionBooks)
    .values({ eventId: bookKeyOf(game), departmentId: await departmentForNew(), ...values })
    .onConflictDoUpdate({ target: productionBooks.eventId, set: values });
  await audit("game.production-book", `Added the production book for ${game.title} (${read.book.cameras.length} crew cameras).`, {
    eventId: game.id,
  });
  revalidatePath(`/events/${game.id}`);
  revalidatePath("/", "layout");
  return { ok: `Saved. ${read.book.cameras.length} crew cameras and ${read.book.replay.length} replay lines were read.` };
}

export async function removeProductionBook(form: FormData) {
  const me = await viewer();
  const opened = await getEvent(Number(form.get("eventId")));
  if (!me || !opened) return;
  const crews = await getEventGroup(opened);
  if (!crews.every((c) => canManageGames(me, c.showTypeId))) return;
  const db = await getDb();
  await db.delete(productionBooks).where(eq(productionBooks.eventId, bookKeyOf(crews[0])));
  await audit("game.production-book", `Removed the production book for ${crews[0].title}.`, { eventId: crews[0].id });
  revalidatePath(`/events/${crews[0].id}`);
  revalidatePath("/", "layout");
}

/** Admin settings › Production Books: which kind of work each position is. */
export async function savePositionKinds(form: FormData) {
  await requireRole("admin");
  const db = await getDb();
  const list = await db
    .select({ id: positions.id })
    .from(positions)
    .where(await inDepartment(positions.departmentId));
  const chosen: Record<string, string> = {};
  for (const p of list) {
    const v = String(form.get(`kind-${p.id}`) ?? "");
    if (isKind(v)) chosen[String(p.id)] = v;
  }
  await setSettings({ [kindsSettingKey]: JSON.stringify(chosen) });
  await audit("settings.production-book", "Changed which positions get Show at a Glance.");
  revalidatePath("/admin");
  revalidatePath("/", "layout");
}
