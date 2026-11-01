"use server";

import { and, asc, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { forgetTimePrefs, getDb } from "@/db";
import { employeeTypes, people, personType } from "@/db/schema";
import { audit } from "@/lib/audit";
import { isUniqueViolation } from "@/lib/db-errors";
import { requireRole } from "@/lib/permissions";

// Staff › Employee Types (Jake, 2026-10-21): the department's names for its kinds
// of employee, each working like a built-in kind (people.type).

type Result = { error?: string; ok?: string } | null;

const input = z.object({
  name: z
    .string()
    .transform((v) => v.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1, "Give the employee type a name.").max(40, "Keep the name to 40 characters or fewer.")),
  worksLike: z.enum(personType.enumValues, { message: "Pick what it works like." }),
});
const id = z.coerce.number().int().positive();

/** Its own Paid, Weekly Hour Limit and Kronos ID (Jake, 2026-11-01); blank follows what it works like. */
function ownRules(form: FormData) {
  const paid = String(form.get("paid") ?? "");
  const limit = String(form.get("hourLimit") ?? "");
  const kronos = String(form.get("kronosId") ?? "");
  const n = Number(limit);
  return {
    paid: paid === "yes" ? true : paid === "no" ? false : null,
    hourLimit: limit === "none" ? "none" : Number.isInteger(n) && n > 0 && n <= 80 ? String(n) : "",
    kronosId: kronos === "banner" || kronos === "employee" ? kronos : "",
  };
}

const done = () => {
  forgetTimePrefs();
  revalidatePath("/", "layout");
};

/** Whether the name is taken by another employee type, ignoring case. */
async function nameTaken(name: string, exceptId?: number) {
  const db = await getDb();
  const rows = await db.select().from(employeeTypes);
  return rows.some((r) => r.id !== exceptId && r.name.toLowerCase() === name.toLowerCase());
}

export async function addEmployeeType(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const parsed = input.safeParse({ name: form.get("name") ?? "", worksLike: form.get("worksLike") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, worksLike } = parsed.data;
  if (await nameTaken(name)) return { error: `There's already an employee type called ${name}.` };
  const db = await getDb();
  const rows = await db.select({ sortOrder: employeeTypes.sortOrder }).from(employeeTypes);
  try {
    await db.insert(employeeTypes).values({ name, worksLike, sortOrder: Math.max(0, ...rows.map((r) => r.sortOrder)) + 1, ...ownRules(form) });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: `There's already an employee type called ${name}.` };
    throw e;
  }
  await audit("staff.employee_type", `Added the ${name} employee type.`);
  done();
  return { ok: `Added ${name}.` };
}

/** Renames an employee type, or changes what it works like for everyone who has it. */
export async function saveEmployeeType(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const typeId = id.safeParse(form.get("id"));
  const parsed = input.safeParse({ name: form.get("name") ?? "", worksLike: form.get("worksLike") });
  if (!typeId.success) return { error: "That employee type no longer exists." };
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, worksLike } = parsed.data;
  if (await nameTaken(name, typeId.data)) return { error: `There's already an employee type called ${name}.` };
  const db = await getDb();
  const [before] = await db.select().from(employeeTypes).where(eq(employeeTypes.id, typeId.data));
  if (!before) return { error: "That employee type no longer exists." };
  await db.transaction(async (tx) => {
    await tx
      .update(employeeTypes)
      .set({ name, worksLike, ...ownRules(form) })
      .where(eq(employeeTypes.id, typeId.data));
    if (worksLike !== before.worksLike) await tx.update(people).set({ type: worksLike }).where(eq(people.employeeTypeId, typeId.data));
  });
  await audit(
    "staff.employee_type",
    before.name === name ? `Saved the ${name} employee type.` : `Renamed the ${before.name} employee type to ${name}.`,
  );
  done();
  return { ok: `Saved ${name}.` };
}

/** Deletes an employee type nobody has. */
export async function deleteEmployeeType(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const typeId = id.safeParse(form.get("id"));
  if (!typeId.success) return { error: "That employee type no longer exists." };
  const db = await getDb();
  const all = await db.select().from(employeeTypes).orderBy(asc(employeeTypes.sortOrder), asc(employeeTypes.id));
  const row = all.find((t) => t.id === typeId.data);
  if (!row) return { error: "That employee type no longer exists." };
  if (all.length === 1) return { error: "Keep at least one employee type." };
  // People with no type picked count toward the first type that works like theirs.
  const first = all.find((t) => t.worksLike === row.worksLike)?.id === row.id;
  const own = await db
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.employeeTypeId, row.id), isNull(people.removedAt)));
  const unpicked = first
    ? await db
        .select({ id: people.id })
        .from(people)
        .where(and(isNull(people.employeeTypeId), eq(people.type, row.worksLike), isNull(people.removedAt)))
    : [];
  const count = own.length + unpicked.length;
  if (count) return { error: `${count === 1 ? "1 person is" : `${count} people are`} ${row.name}. Move them to another employee type first.` };
  await db.delete(employeeTypes).where(eq(employeeTypes.id, row.id));
  await audit("staff.employee_type", `Deleted the ${row.name} employee type.`);
  done();
  return { ok: `Deleted ${row.name}.` };
}
