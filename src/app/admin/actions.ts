"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { people, personRole, schedulerPositions, schedulerShowTypes } from "@/db/schema";
import { requireRole } from "@/lib/permissions";
import { normalizeHex } from "@/lib/colors";
import { setSettings } from "@/lib/settings";

type Result = { error?: string; ok?: string } | null;

const id = z.coerce.number().int().positive();

/** The color of the tab bars: a preset or a typed hex code. */
export async function saveNavColor(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const hex = normalizeHex(String(form.get("color") ?? ""));
  if (!hex) return { error: "Enter a hex color like #13294B." };
  await setSettings({ navColor: hex });
  revalidatePath("/", "layout");
  return { ok: `Saved. The tab bars are now ${hex.toUpperCase()}.` };
}

/** The secondary color: the bar across the top of every page. An empty color removes it. */
export async function saveTopColor(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const raw = String(form.get("color") ?? "").trim();
  if (!raw || form.get("clear") === "1") {
    await setSettings({ topColor: null });
    revalidatePath("/", "layout");
    return { ok: "Removed. The top of each page is plain again." };
  }
  const hex = normalizeHex(raw);
  if (!hex) return { error: "Enter a hex color like #DD550C." };
  await setSettings({ topColor: hex });
  revalidatePath("/", "layout");
  return { ok: `Saved. The top bar is now ${hex.toUpperCase()}.` };
}

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/** The department logo shown top left. */
export async function saveLogo(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const file = form.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a logo image." };
  if (!LOGO_TYPES.includes(file.type)) return { error: "Logos must be PNG, JPEG, WebP, or GIF." };
  if (file.size > MAX_LOGO_BYTES) return { error: "Logos must be under 2 MB." };
  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  await setSettings({ logo: data, logoType: file.type, logoVersion: String(Date.now()) });
  revalidatePath("/", "layout");
  return { ok: "Logo saved." };
}

export async function removeLogo(): Promise<void> {
  await requireRole("admin");
  await setSettings({ logo: null, logoType: null, logoVersion: null });
  revalidatePath("/", "layout");
}

/**
 * One person's permissions: their role, the show types and positions they
 * schedule (schedulers only), and whether their account is enabled.
 */
export async function savePermissions(_prev: Result, form: FormData): Promise<Result> {
  const me = await requireRole("admin");
  const personId = id.parse(form.get("personId"));
  const role = z.enum(personRole.enumValues).parse(form.get("role"));
  const active = form.get("active") === "on";
  const showTypeIds = [...new Set(form.getAll("showTypeIds").map((v) => id.parse(v)))];
  const positionIds = [...new Set(form.getAll("positionIds").map((v) => id.parse(v)))];
  if (role === "scheduler" && !showTypeIds.length && !positionIds.length) {
    return { error: "Pick at least one show type or position for this scheduler." };
  }

  const db = await getDb();
  const [person] = await db.select().from(people).where(eq(people.id, personId));
  if (!person) return { error: "That person was removed." };
  // Someone has to stay an administrator.
  if (person.role === "admin" && (role !== "admin" || !active)) {
    const [other] = await db
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.role, "admin"), eq(people.active, true), ne(people.id, personId)))
      .limit(1);
    if (!other) return { error: "There has to be at least one active administrator. Make someone else an administrator first." };
  }
  if (personId === me.id && !active) return { error: "You can't disable your own account." };

  await db.update(people).set({ role, active }).where(eq(people.id, personId));
  await db.delete(schedulerShowTypes).where(eq(schedulerShowTypes.personId, personId));
  await db.delete(schedulerPositions).where(eq(schedulerPositions.personId, personId));
  if (role === "scheduler") {
    if (showTypeIds.length) await db.insert(schedulerShowTypes).values(showTypeIds.map((showTypeId) => ({ personId, showTypeId })));
    if (positionIds.length) await db.insert(schedulerPositions).values(positionIds.map((positionId) => ({ personId, positionId })));
  }
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}
