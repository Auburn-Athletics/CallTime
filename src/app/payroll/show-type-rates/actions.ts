"use server";

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { forgetTimePrefs, getDb } from "@/db";
import { personPositions, positions, rateTypes, showTypes } from "@/db/schema";
import { audit } from "@/lib/audit";
import { inDepartment } from "@/lib/department";
import { builtInRateName, isBuiltInRate } from "@/lib/pay";
import { requirePower } from "@/lib/permissions";

// Payroll › Show Type Rates (Jake, 2026-10-21): name the rate types, say which
// are paid by the hour, add the department's own, and pick each show type's.

type Result = { error?: string; ok?: string } | null;

const name = z
  .string()
  .transform((v) => v.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(1, "Give the rate type a name.").max(40, "Keep the name to 40 characters or fewer."));

const done = () => {
  forgetTimePrefs();
  revalidatePath("/", "layout");
};

/** The name each rate type goes by, for the duplicate check. */
async function namesInUse(exceptKey?: string) {
  const db = await getDb();
  const rows = await db.select().from(rateTypes);
  return rows.filter((r) => r.key !== exceptKey).map((r) => (r.name || builtInRateName(r.key) || "").toLowerCase());
}

/** Renames a rate type and sets whether it's paid by the hour. */
export async function saveRateType(_prev: Result, form: FormData): Promise<Result> {
  await requirePower("payroll");
  const key = String(form.get("key") ?? "");
  const parsed = name.safeParse(String(form.get("name") ?? ""));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const perHour = form.get("perHour") === "1";
  if ((await namesInUse(key)).includes(parsed.data.toLowerCase())) return { error: `There's already a rate type called ${parsed.data}.` };
  const db = await getDb();
  // A built-in rate type given back its own name stores none, so it keeps following the built-in name.
  const stored = isBuiltInRate(key) && parsed.data === builtInRateName(key) ? null : parsed.data;
  const [old] = await db.select().from(rateTypes).where(eq(rateTypes.key, key));
  const [row] = await db.update(rateTypes).set({ name: stored, perHour }).where(eq(rateTypes.key, key)).returning();
  if (!row) return { error: "That rate type no longer exists." };
  // Before and after, so the activity log shows what changed (security review, 2026-11-18).
  const paid = (h: boolean) => (h ? "per hour" : "per game");
  const was = old ? `${old.name || builtInRateName(key) || key}, paid ${paid(old.perHour)}` : "nothing";
  await audit("pay.rate_type", `Changed a rate type from ${was} to ${parsed.data}, paid ${paid(perHour)}.`);
  done();
  return { ok: `Saved ${parsed.data}.` };
}

/** Adds the department's own rate type ("c1", "c2"…). Its amounts are set per position on the Time Card. */
export async function addRateType(_prev: Result, form: FormData): Promise<Result> {
  await requirePower("payroll");
  const parsed = name.safeParse(String(form.get("name") ?? ""));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const perHour = form.get("perHour") === "1";
  if ((await namesInUse()).includes(parsed.data.toLowerCase())) return { error: `There's already a rate type called ${parsed.data}.` };
  const db = await getDb();
  const rows = await db.select().from(rateTypes);
  const next = Math.max(0, ...rows.map((r) => (/^c\d+$/.test(r.key) ? Number(r.key.slice(1)) : 0))) + 1;
  const sortOrder = Math.max(0, ...rows.map((r) => r.sortOrder)) + 1;
  await db.insert(rateTypes).values({ key: `c${next}`, name: parsed.data, perHour, sortOrder });
  await audit("pay.rate_type", `Added the ${parsed.data} rate type, paid ${perHour ? "per hour" : "per game"}.`);
  done();
  return { ok: `Added ${parsed.data}. Set its amount for each position on the Time Card.` };
}

/** Deletes one of the department's own rate types, once no show type pays it. */
export async function deleteRateType(_prev: Result, form: FormData): Promise<Result> {
  await requirePower("payroll");
  const key = String(form.get("key") ?? "");
  if (isBuiltInRate(key)) return { error: "Built-in rate types can be renamed but not deleted." };
  const db = await getDb();
  const [row] = await db.select().from(rateTypes).where(eq(rateTypes.key, key));
  if (!row) return { error: "That rate type no longer exists." };
  const using = await db.select({ name: showTypes.name }).from(showTypes).where(eq(showTypes.rateKey, key));
  if (using.length)
    return {
      error: `${using.map((s) => s.name).join(", ")} still ${using.length === 1 ? "pays" : "pay"} ${row.name}. Pick another rate for ${using.length === 1 ? "it" : "them"} first.`,
    };
  await db.transaction(async (tx) => {
    await tx.delete(rateTypes).where(eq(rateTypes.key, key));
    // Its amounts on positions and people go with it.
    await tx
      .update(positions)
      .set({ extraRates: sql`nullif(${positions.extraRates} - ${key}, '{}'::jsonb)` })
      .where(sql`${positions.extraRates} ? ${key}`);
    await tx
      .update(personPositions)
      .set({ extraRates: sql`nullif(${personPositions.extraRates} - ${key}, '{}'::jsonb)` })
      .where(sql`${personPositions.extraRates} ? ${key}`);
  });
  await audit("pay.rate_type", `Deleted the ${row.name} rate type.`);
  done();
  return { ok: `Deleted ${row.name}.` };
}

/** Each show type's rate type from its picker ("rate-<showTypeId>"); "auto" goes back to picking by name. */
export async function saveShowTypeRates(_prev: Result, form: FormData): Promise<Result> {
  await requirePower("payroll");
  const db = await getDb();
  const [types, shows] = await Promise.all([
    db.select().from(rateTypes),
    db
      .select()
      .from(showTypes)
      .where(await inDepartment(showTypes.departmentId)),
  ]);
  const keys = new Set(types.map((t) => t.key));
  let changed = 0;
  for (const s of shows) {
    const raw = form.get(`rate-${s.id}`);
    if (raw == null) continue;
    const key = raw === "auto" ? null : String(raw);
    if (key != null && !keys.has(key)) return { error: "One of those rate types no longer exists. Reload the page and try again." };
    if (key === s.rateKey) continue;
    await db.update(showTypes).set({ rateKey: key }).where(eq(showTypes.id, s.id));
    changed++;
  }
  if (changed) await audit("pay.show_type_rates", `Changed which rate ${changed === 1 ? "1 show type pays" : `${changed} show types pay`}.`);
  done();
  return { ok: changed ? `Saved. ${changed === 1 ? "1 show type" : `${changed} show types`} changed.` : "Nothing changed." };
}
