"use server";

import { departmentForNew, inDepartment, requireHere } from "@/lib/department";
import { and, eq, notInArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { forgetTimePrefs, getDb } from "@/db";
import { documents, personPositions, positions, shifts, showTypePositions, showTypes } from "@/db/schema";
import { parsePrefs, PREFS_COOKIE, type WidgetId } from "@/lib/dashboard-prefs";
import { parseShowColor } from "@/lib/show-colors";
import { rateField, rateKinds } from "@/lib/pay";
import { defaultCount } from "@/lib/positions";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/permissions";
import { nowLocal } from "@/lib/time";
import { dashboardDepartment, saveDashboardStart } from "@/lib/settings";
import { documentType } from "@/lib/uploads";

import { id, formRates, applyHourlyOnly, formHourlyOnly, RateColumns } from "./shared";

export async function createPosition(form: FormData) {
  await requireRole("admin");
  const name = z.string().trim().min(1).parse(form.get("name"));
  const db = await getDb();
  await db
    .insert(positions)
    .values({ name, sortOrder: 100, someGames: /observ/i.test(name), departmentId: await departmentForNew() })
    .onConflictDoNothing();
  revalidatePath("/setup");
}

/** Sets the positions (and how many of each) a show type normally needs. */
export async function setShowTypePositions(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("showTypeId"));
  await requireHere(showTypes, showTypeId);
  const rows = [...form.entries()]
    .filter(([k]) => k.startsWith("count-"))
    .map(([k, v]) => ({ positionId: id.parse(k.slice(6)), count: z.coerce.number().int().min(0).max(30).catch(0).parse(v) }))
    .filter((r) => r.count > 0);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(showTypePositions).where(eq(showTypePositions.showTypeId, showTypeId));
    if (rows.length) await tx.insert(showTypePositions).values(rows.map((r) => ({ ...r, showTypeId })));
  });
  revalidatePath("/", "layout");
}

export async function createShowType(form: FormData) {
  await requireRole("admin");
  const name = z.string().trim().min(1).parse(form.get("name"));
  const color = parseShowColor(form.get("color"));
  const db = await getDb();
  const departmentId = await departmentForNew();
  const existing = await db.select().from(showTypes).where(eq(showTypes.departmentId, departmentId));
  await db
    .insert(showTypes)
    .values({ name, color, sortOrder: existing.length, isTraining: /train/i.test(name), departmentId })
    .onConflictDoNothing();
  revalidatePath("/", "layout");
}

/**
 * Adds a position to a show type by name. A name the department hasn't used
 * before becomes a new position.
 */
export async function addShowTypePosition(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("showTypeId"));
  await requireHere(showTypes, showTypeId);
  const name = z.string().trim().min(1).max(60).parse(form.get("name"));
  const count = z.coerce
    .number()
    .int()
    .min(1)
    .max(30)
    .optional()
    .catch(undefined)
    .parse(form.get("count") || undefined);
  const db = await getDb();
  const departmentId = await departmentForNew();
  const all = await db.select().from(positions).where(eq(positions.departmentId, departmentId));
  let position = all.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (!position)
    [position] = await db
      .insert(positions)
      .values({ name, sortOrder: 100, someGames: /observ/i.test(name), departmentId })
      .returning();
  await db
    .insert(showTypePositions)
    .values({ showTypeId, positionId: position.id, count: count ?? defaultCount(position) })
    .onConflictDoNothing();
  revalidatePath("/", "layout");
}

/** How many of a position a show type's new games start with. */
export async function setShowTypePositionCount(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("showTypeId"));
  const positionId = id.parse(form.get("positionId"));
  await requireHere(showTypes, showTypeId);
  await requireHere(positions, positionId);
  const count = z.coerce.number().int().min(1).max(30).catch(1).parse(form.get("count"));
  const db = await getDb();
  await db
    .update(showTypePositions)
    .set({ count })
    .where(and(eq(showTypePositions.showTypeId, showTypeId), eq(showTypePositions.positionId, positionId)));
  revalidatePath("/", "layout");
}

/**
 * Takes a position out of a show type. Games already on the schedule keep
 * their shifts. A position no show type uses any more, and no shift has ever
 * used, is deleted outright.
 */
export async function removeShowTypePosition(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("showTypeId"));
  const positionId = id.parse(form.get("positionId"));
  await requireHere(showTypes, showTypeId);
  await requireHere(positions, positionId);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(showTypePositions).where(and(eq(showTypePositions.showTypeId, showTypeId), eq(showTypePositions.positionId, positionId)));
    const [elsewhere] = await tx.select().from(showTypePositions).where(eq(showTypePositions.positionId, positionId)).limit(1);
    const [used] = await tx.select({ id: shifts.id }).from(shifts).where(eq(shifts.positionId, positionId)).limit(1);
    if (!elsewhere && !used) await tx.delete(positions).where(eq(positions.id, positionId));
  });
  revalidatePath("/", "layout");
}

/**
 * The Add show type pop-up: a name, a color, and the positions it needs
 * (checked existing ones with how many of each, plus any new position names).
 */
export async function addShowType(_prev: { error?: string; ok?: string } | null, form: FormData) {
  await requireRole("admin");
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Give the show type a name." };
  if (name.length > 60) return { error: "Keep the name under 60 characters." };
  const color = parseShowColor(form.get("color"));
  const count = (key: string) => z.coerce.number().int().min(1).max(30).catch(1).parse(form.get(key));
  const picked = form
    .getAll("positionIds")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0)
    .map((positionId) => ({ positionId, count: count(`count-${positionId}`) }));
  const newNames = [
    ...new Set(
      form
        .getAll("newPositions")
        .map((v) => String(v).trim())
        .filter((v) => v && v.length <= 60),
    ),
  ];

  const db = await getDb();
  const departmentId = await departmentForNew();
  const existing = await db.select().from(showTypes).where(eq(showTypes.departmentId, departmentId));
  if (existing.some((t) => t.name.toLowerCase() === name.toLowerCase())) return { error: `There's already a show type called ${name}.` };
  await db.transaction(async (tx) => {
    // A name with "train" in it starts as a training; the Training checkbox changes it (Jake, 2026-11-01).
    const [type] = await tx
      .insert(showTypes)
      .values({ name, color, sortOrder: existing.length, isTraining: /train/i.test(name), departmentId })
      .returning();
    const all = await tx.select().from(positions).where(eq(positions.departmentId, departmentId));
    for (const n of newNames) {
      let position = all.find((p) => p.name.toLowerCase() === n.toLowerCase());
      if (!position)
        [position] = await tx
          .insert(positions)
          .values({ name: n, sortOrder: 100, someGames: /observ/i.test(n), departmentId })
          .returning();
      if (!picked.some((p) => p.positionId === position.id)) picked.push({ positionId: position.id, count: defaultCount(position) });
    }
    if (picked.length)
      await tx
        .insert(showTypePositions)
        .values(picked.map((p) => ({ ...p, showTypeId: type.id })))
        .onConflictDoNothing();
  });
  revalidatePath("/", "layout");
  return { ok: `${name} added with ${picked.length} ${picked.length === 1 ? "position" : "positions"}.` };
}

/** The show types checked on Add position or a position's Edit, each with how many a game needs. */
function pickedShowTypes(form: FormData) {
  const count = (key: string) => z.coerce.number().int().min(1).max(30).catch(1).parse(form.get(key));
  return [...new Set(form.getAll("showTypeIds").map((v) => Number(v)))]
    .filter((n) => Number.isInteger(n) && n > 0)
    .map((showTypeId) => ({ showTypeId, count: count(`count-${showTypeId}`) }));
}

/**
 * The Add position pop-up: one or more positions, each with a name and
 * optional digital, VB, linear and football rates, and the show types that use them (with how many a
 * game needs). Saves all of them or none.
 */
export async function addPosition(_prev: { error?: string; ok?: string } | null, form: FormData) {
  await requireRole("admin");
  const rows = form
    .getAll("name")
    .map((v, i) => ({ name: String(v).trim(), i }))
    .filter((r) => r.name || rateKinds().some((k) => String(form.getAll(rateField(k))[r.i] ?? "").trim()));
  if (!rows.length) return { error: "Give the position a name." };
  const db = await getDb();
  const departmentId = await departmentForNew();
  const taken = new Set(
    (await db.select({ name: positions.name }).from(positions).where(eq(positions.departmentId, departmentId))).map((p) => p.name.toLowerCase()),
  );
  const values: ({ name: string; sortOrder: number; someGames: boolean; departmentId: number } & RateColumns)[] = [];
  for (const [n, r] of rows.entries()) {
    const which = rows.length > 1 ? ` (row ${n + 1})` : "";
    if (!r.name) return { error: `Give every position a name${which}.` };
    if (r.name.length > 60) return { error: `Keep names under 60 characters${which}.` };
    const rates = formRates(form, "", r.i);
    if (!rates) return { error: `Enter the rates for ${r.name} as dollar amounts, like 12.50, or leave them blank.` };
    if (taken.has(r.name.toLowerCase())) return { error: `There's already a position called ${r.name}.` };
    taken.add(r.name.toLowerCase());
    values.push({ name: r.name, sortOrder: 100, someGames: /observ/i.test(r.name), departmentId, ...rates });
  }
  const picked = pickedShowTypes(form);

  const added = await db.transaction(async (tx) => {
    const added = await tx.insert(positions).values(values).returning();
    if (picked.length)
      await tx
        .insert(showTypePositions)
        .values(added.flatMap((p) => picked.map((t) => ({ ...t, positionId: p.id }))))
        .onConflictDoNothing();
    return added;
  });
  revalidatePath("/", "layout");
  const what = added.length === 1 ? added[0].name : `${added.length} positions`;
  const noPay = rows.every((r) => !rateKinds().some((k) => String(form.getAll(rateField(k))[r.i] ?? "").trim()));
  return {
    ok: `${what} added${picked.length ? ` to ${picked.length} ${picked.length === 1 ? "show type" : "show types"}` : ""}.${noPay ? " It has no pay rates yet: press Edit on it to set them." : ""}`,
  };
}

/**
 * The Edit form on Staff › Positions: a position's name, the show types that use it, and its digital, VB,
 * linear and football rates. With "applyToStaff", everyone already approved for it gets them too.
 */
export async function editPosition(_prev: { error?: string; ok?: string } | null, form: FormData) {
  await requireRole("admin");
  const positionId = id.parse(form.get("id"));
  await requireHere(positions, positionId);
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Give the position a name." };
  if (name.length > 60) return { error: "Keep the name under 60 characters." };
  const hourlyOnly = form.get("hourlyOnly") === "on";
  const rates = hourlyOnly ? formHourlyOnly(form) : formRates(form);
  if (!rates) return { error: "Enter the rates as dollar amounts, like 12.50, or leave them blank." };
  const sizeRaw = String(form.get("defaultCount") ?? "").trim();
  const defaultCrew = sizeRaw ? Number(sizeRaw) : 1;
  if (!Number.isInteger(defaultCrew) || defaultCrew < 1 || defaultCrew > 30) return { error: "Default crew size is a whole number from 1 to 30." };
  const db = await getDb();
  const all = await db
    .select()
    .from(positions)
    .where(await inDepartment(positions.departmentId));
  if (all.some((p) => p.id !== positionId && p.name.toLowerCase() === name.toLowerCase()))
    return { error: `There's already a position called ${name}.` };
  await db.transaction(async (tx) => {
    await tx
      .update(positions)
      .set({ name, hourlyOnly, tesRateCents: null, defaultCount: defaultCrew, someGames: form.get("someGames") === "on", ...rates })
      .where(eq(positions.id, positionId));
    // The show types that use it, from the same Edit (Jake, 2026-10-14). Games already scheduled keep their spots.
    if (form.get("showTypesSent")) {
      const picked = pickedShowTypes(form);
      const pickedIds = picked.map((t) => t.showTypeId);
      await tx
        .delete(showTypePositions)
        .where(and(eq(showTypePositions.positionId, positionId), pickedIds.length ? notInArray(showTypePositions.showTypeId, pickedIds) : undefined));
      for (const t of picked)
        await tx
          .insert(showTypePositions)
          .values({ ...t, positionId })
          .onConflictDoUpdate({ target: [showTypePositions.showTypeId, showTypePositions.positionId], set: { count: t.count } });
    }
    if (form.get("applyToStaff") === "on") {
      if (hourlyOnly) await applyHourlyOnly(tx, positionId, rates);
      else await tx.update(personPositions).set(rates).where(eq(personPositions.positionId, positionId));
    }
  });
  await audit("rates.changed", `Edited position ${name}${form.get("applyToStaff") === "on" ? ", and gave its rates to staff in it" : ""}.`);
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Deletes a position no shift has used; its show type links and staff approvals go with it. */
export async function deletePosition(form: FormData) {
  await requireRole("admin");
  const positionId = id.parse(form.get("id"));
  await requireHere(positions, positionId);
  const db = await getDb();
  const [used] = await db.select({ id: shifts.id }).from(shifts).where(eq(shifts.positionId, positionId)).limit(1);
  if (used) return;
  await db.delete(positions).where(eq(positions.id, positionId));
  revalidatePath("/", "layout");
}

/** Renaming a show type from Staff › Show types. Its games, positions and staff keep it. */
export async function renameShowType(_prev: { error?: string; ok?: string } | null, form: FormData): Promise<{ error?: string; ok?: string }> {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("id"));
  await requireHere(showTypes, showTypeId);
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Give it a name." };
  if (name.length > 60) return { error: "Keep it under 60 characters." };
  const db = await getDb();
  const all = await db
    .select({ id: showTypes.id, name: showTypes.name })
    .from(showTypes)
    .where(await inDepartment(showTypes.departmentId));
  if (all.some((t) => t.id !== showTypeId && t.name.toLowerCase() === name.toLowerCase()))
    return { error: `There's already a show type called ${name}.` };
  await db.update(showTypes).set({ name }).where(eq(showTypes.id, showTypeId));
  revalidatePath("/", "layout");
  return { ok: "Renamed." };
}

/** Staff › Show Types: a show type's color, a preset or any color picked (Jake, 2026-10-21). */
export async function setShowTypeColor(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("id"));
  await requireHere(showTypes, showTypeId);
  const color = parseShowColor(form.get("color"));
  const db = await getDb();
  await db.update(showTypes).set({ color }).where(eq(showTypes.id, showTypeId));
  forgetTimePrefs();
  revalidatePath("/", "layout");
}

/**
 * Gives a show type its own Units and Adjusted Unit columns in Payroll › Pay Period, kept out of the
 * total (Jake, 2026-10-19: Auburn's WEP-AV), or puts it back with the rest.
 */
export async function setShowTypeOwnUnits(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("id"));
  await requireHere(showTypes, showTypeId);
  const ownUnits = form.get("ownUnits") === "1";
  const db = await getDb();
  const [t] = await db.update(showTypes).set({ ownUnits }).where(eq(showTypes.id, showTypeId)).returning({ name: showTypes.name });
  if (t) await audit("showtype.units", `${t.name}: ${ownUnits ? "its own units in Pay Period" : "counted with the rest in Pay Period"}.`);
  revalidatePath("/", "layout");
}

/** The Training checkbox on a show type (Jake, 2026-11-01), in place of going by "train" in its name. */
export async function setShowTypeTraining(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("id"));
  await requireHere(showTypes, showTypeId);
  const isTraining = form.get("isTraining") === "1";
  const db = await getDb();
  const [t] = await db.update(showTypes).set({ isTraining }).where(eq(showTypes.id, showTypeId)).returning({ name: showTypes.name });
  if (t) await audit("showtype.training", `${t.name}: ${isTraining ? "a training" : "not a training"}.`);
  revalidatePath("/", "layout");
}

/** Deleting a show type keeps its events; they just lose the label. */
export async function deleteShowType(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("id"));
  await requireHere(showTypes, showTypeId);
  const db = await getDb();
  await db.delete(showTypes).where(eq(showTypes.id, showTypeId));
  revalidatePath("/", "layout");
}

/** Shows, hides, or moves one dashboard panel for this browser. */
export async function updateDashboard(form: FormData) {
  await requireRole("scheduler");
  const [op, widget] = String(form.get("op") ?? "").split(":") as [string, WidgetId];
  const store = await cookies();
  const prefs = parsePrefs(store.get(PREFS_COOKIE)?.value, (await dashboardDepartment()).start);
  // Back to the department's starting layout.
  if (op === "reset") {
    store.delete(PREFS_COOKIE);
    revalidatePath("/");
    return;
  }
  // An administrator makes their layout everyone's starting layout (Jake, 2026-11-01).
  if (op === "everyone") {
    await requireRole("admin");
    await saveDashboardStart(prefs);
    await audit("settings.dashboard", "Made their Dashboard layout the starting layout for everyone.");
    revalidatePath("/");
    return;
  }
  const i = prefs.order.indexOf(widget);
  if (i === -1) return;

  if (op === "toggle") {
    prefs.hidden = prefs.hidden.includes(widget) ? prefs.hidden.filter((w) => w !== widget) : [...prefs.hidden, widget];
  } else if (op === "up" && i > 0) {
    [prefs.order[i - 1], prefs.order[i]] = [prefs.order[i], prefs.order[i - 1]];
  } else if (op === "down" && i < prefs.order.length - 1) {
    [prefs.order[i + 1], prefs.order[i]] = [prefs.order[i], prefs.order[i + 1]];
  }
  store.set(PREFS_COOKIE, JSON.stringify(prefs), { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/");
}

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

/** Adds a shared document for the whole department. */
export async function uploadDocument(form: FormData) {
  await requireRole("admin");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Choose a file to upload");
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error("Files must be under 10 MB");
  const title =
    z
      .string()
      .trim()
      .parse(form.get("title") ?? "") || file.name.replace(/\.[^.]+$/, "");
  // The type comes from the file's name and first bytes, never the browser (src/lib/uploads.ts).
  const data = new Uint8Array(await file.arrayBuffer());
  const kind = documentType(file.name, data);
  if ("error" in kind) throw new Error(kind.error);
  const db = await getDb();
  await db.insert(documents).values({
    title,
    fileName: file.name,
    contentType: kind.type,
    size: file.size,
    data,
    uploadedAt: nowLocal(),
    departmentId: await departmentForNew(),
  });
  revalidatePath("/");
}

export async function deleteDocument(form: FormData) {
  await requireRole("admin");
  const docId = id.parse(form.get("id"));
  await requireHere(documents, docId);
  const db = await getDb();
  await db.delete(documents).where(eq(documents.id, docId));
  revalidatePath("/");
}

// Time clock
