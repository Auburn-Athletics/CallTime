"use server";

// Admin settings: who is an administrator or scheduler, and the roles the department adds (split from actions.ts, security review 2026-11-18).

import { currentDepartmentId, requirePeopleHere, tagTransaction } from "@/lib/department";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { customRoles, people, personRole, positions, schedulerPositions, schedulerShowTypes, showTypes } from "@/db/schema";
import { isPower, powersLabel } from "@/lib/role-powers";
import { audit } from "@/lib/audit";
import { MAX_ADMINS } from "@/lib/plan";
import { requireRole, ROLE_LABEL } from "@/lib/permissions";

type Result = { error?: string; ok?: string } | null;

const id = z.coerce.number().int().positive();

/**
 * One person's permissions: their role, the show types and positions they
 * schedule (schedulers only), and whether their account is enabled.
 */
export async function savePermissions(_prev: Result, form: FormData): Promise<Result> {
  const me = await requireRole("admin");
  const personId = id.parse(form.get("personId"));
  // Only people in this administrator's department (security review, 2026-11-18).
  await requirePeopleHere(personId);
  // A role the department added comes as "custom:<id>" and gives them the role it starts from (Jake, 2026-10-21).
  const picked = String(form.get("role") ?? "");
  const added = picked.startsWith("custom:")
    ? await getDb().then((db) =>
        db
          .select()
          .from(customRoles)
          .where(eq(customRoles.id, Number(picked.slice(7)))),
      )
    : null;
  if (added && !added[0]) return { error: "That role no longer exists. Reload the page and pick another." };
  const customRoleId = added?.[0]?.id ?? null;
  const role = added ? added[0].base : z.enum(personRole.enumValues).parse(picked);
  const active = form.get("active") === "on";
  const showTypeIds = [...new Set(form.getAll("showTypeIds").map((v) => id.parse(v)))];
  const positionIds = [...new Set(form.getAll("positionIds").map((v) => id.parse(v)))];
  if (role === "scheduler" && !showTypeIds.length && !positionIds.length) {
    return { error: "Pick at least one show type or position for this full-time staff member." };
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
  // Every plan includes up to MAX_ADMINS administrators (Jake, 2026-10-21).
  if (role === "admin" && active && (person.role !== "admin" || !person.active)) {
    const admins = await db
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.role, "admin"), eq(people.active, true), isNull(people.removedAt), ne(people.id, personId)));
    if (admins.length >= MAX_ADMINS)
      return { error: `You already have ${MAX_ADMINS} administrators, the most a plan includes. Make one of them Full-Time Staff first.` };
  }

  const departmentId = await currentDepartmentId();
  const lastAdmin = await db.transaction(async (tx) => {
    // Checked again here with the administrators' rows locked (security review, 2026-11-18): two administrators
    // demoting each other at the same moment can't both pass the check above and leave nobody.
    if (person.role === "admin" && (role !== "admin" || !active)) {
      const admins = await tx
        .select({ id: people.id })
        .from(people)
        .where(and(eq(people.role, "admin"), eq(people.active, true)))
        .orderBy(people.id)
        .for("update");
      if (!admins.some((a) => a.id !== personId)) return true;
    }
    await tagTransaction(tx, departmentId); // the role is the one they have in this department
    await tx.update(people).set({ role, customRoleId, active }).where(eq(people.id, personId));
    // Their scheduler scope in other departments stays.
    const here = departmentId;
    await tx
      .delete(schedulerShowTypes)
      .where(
        and(
          eq(schedulerShowTypes.personId, personId),
          here == null
            ? undefined
            : inArray(schedulerShowTypes.showTypeId, tx.select({ id: showTypes.id }).from(showTypes).where(eq(showTypes.departmentId, here))),
        ),
      );
    await tx
      .delete(schedulerPositions)
      .where(
        and(
          eq(schedulerPositions.personId, personId),
          here == null
            ? undefined
            : inArray(schedulerPositions.positionId, tx.select({ id: positions.id }).from(positions).where(eq(positions.departmentId, here))),
        ),
      );
    if (role === "scheduler") {
      if (showTypeIds.length) await tx.insert(schedulerShowTypes).values(showTypeIds.map((showTypeId) => ({ personId, showTypeId })));
      if (positionIds.length) await tx.insert(schedulerPositions).values(positionIds.map((positionId) => ({ personId, positionId })));
    }
    return false;
  });
  if (lastAdmin) return { error: "There has to be at least one active administrator. Make someone else an administrator first." };
  const changes = [
    (person.role !== role || person.customRoleId !== customRoleId) && `role ${ROLE_LABEL[person.role]} → ${added?.[0]?.name ?? ROLE_LABEL[role]}`,
    person.active !== active && (active ? "account enabled" : "account disabled"),
    role === "scheduler" && `scheduler scope ${showTypeIds.length} show types, ${positionIds.length} positions`,
  ].filter(Boolean);
  if (changes.length) await audit("person.permissions", `${person.firstName} ${person.lastName}: ${changes.join("; ")}.`, { personId });
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

const roleInput = z.object({
  name: z
    .string()
    .transform((v) => v.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1, "Give the role a name.").max(40, "Keep the name to 40 characters or fewer.")),
  base: z.enum(["employee", "scheduler"], { message: "Pick what the role starts from." }),
});

/** A role's name, starting role and jobs from the Roles card; jobs only count on a role built on Full-Time Staff. */
function readRole(form: FormData) {
  const parsed = roleInput.safeParse({ name: form.get("name") ?? "", base: form.get("base") });
  if (!parsed.success) return { error: parsed.error.issues[0].message } as const;
  const powers = parsed.data.base === "scheduler" ? [...new Set(form.getAll("powers").map(String).filter(isPower))] : [];
  return { ...parsed.data, powers } as const;
}

/** A role name that's already a built-in role or another added one, ignoring case. */
async function roleNameTaken(name: string, exceptId?: number) {
  const builtIn = Object.values(ROLE_LABEL).some((l) => l.toLowerCase() === name.toLowerCase());
  if (builtIn) return true;
  const db = await getDb();
  const rows = await db.select().from(customRoles);
  return rows.some((r) => r.id !== exceptId && r.name.toLowerCase() === name.toLowerCase());
}

/** Admin settings › Scheduling › Roles › Add Role (Jake, 2026-10-21). */
export async function addRole(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const role = readRole(form);
  if ("error" in role) return { error: role.error };
  if (await roleNameTaken(role.name)) return { error: `There's already a role called ${role.name}.` };
  const db = await getDb();
  await db.insert(customRoles).values(role);
  await audit("settings.roles", `Added the ${role.name} role (${ROLE_LABEL[role.base]}: ${powersLabel(role.powers)}).`);
  revalidatePath("/", "layout");
  return { ok: `Added ${role.name}. Give it to people in Permissions below.` };
}

/** Changes an added role. Everyone who has it moves with it when what it starts from changes. */
export async function saveRole(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const roleId = id.safeParse(form.get("id"));
  const role = readRole(form);
  if (!roleId.success) return { error: "That role no longer exists." };
  if ("error" in role) return { error: role.error };
  if (await roleNameTaken(role.name, roleId.data)) return { error: `There's already a role called ${role.name}.` };
  const db = await getDb();
  const [before] = await db.select().from(customRoles).where(eq(customRoles.id, roleId.data));
  if (!before) return { error: "That role no longer exists." };
  await db.transaction(async (tx) => {
    await tx.update(customRoles).set(role).where(eq(customRoles.id, roleId.data));
    if (role.base !== before.base) {
      // Administrators who still had it keep being administrators.
      await tx
        .update(people)
        .set({ role: role.base })
        .where(and(eq(people.customRoleId, roleId.data), ne(people.role, "admin")));
    }
  });
  await audit("settings.roles", `Changed the ${role.name} role (${ROLE_LABEL[role.base]}: ${powersLabel(role.powers)}).`);
  revalidatePath("/", "layout");
  return { ok: `Saved ${role.name}.` };
}

/** Deletes an added role; anyone who had it keeps the role it started from. */
export async function deleteRole(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const roleId = id.safeParse(form.get("id"));
  if (!roleId.success) return { error: "That role no longer exists." };
  const db = await getDb();
  const [gone] = await db.delete(customRoles).where(eq(customRoles.id, roleId.data)).returning();
  if (!gone) return { error: "That role no longer exists." };
  await audit("settings.roles", `Deleted the ${gone.name} role.`);
  revalidatePath("/", "layout");
  return { ok: `Deleted ${gone.name}. Anyone who had it is now a ${ROLE_LABEL[gone.base]}.` };
}
