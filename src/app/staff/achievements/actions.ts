"use server";

import { eq, inArray } from "drizzle-orm";
import { departmentForNew, requireHere, requirePeopleHere } from "@/lib/department";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { achievementRule, achievements, people, personAchievements } from "@/db/schema";
import { audit } from "@/lib/audit";
import { checkAchievements, unlock } from "@/lib/achievements";
import { BADGES, PERIODS } from "@/lib/achievement-rules";
import { requireRole } from "@/lib/permissions";
import { nowLocal } from "@/lib/time";

type Result = { error?: string; ok?: string };

const id = z.coerce.number().int().positive();
const optionalId = (v: FormDataEntryValue | null) => id.safeParse(v).data ?? null;
const refresh = () => revalidatePath("/", "layout");

/** Staff › Achievements: adds one, or changes it (Jake, 2026-10-26: administrators decide what the achievements are). */
export async function saveAchievement(_prev: Result | null, form: FormData): Promise<Result> {
  await requireRole("admin");
  const achievementId = optionalId(form.get("id"));
  await requireHere(achievements, achievementId);
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Give the achievement a name." };
  if (name.length > 60) return { error: "Keep the name under 60 characters." };
  const description =
    String(form.get("description") ?? "")
      .trim()
      .slice(0, 200) || null;
  const rawBadge = String(form.get("badge") ?? "").trim();
  const badge = BADGES.includes(rawBadge) ? rawBadge : [...rawBadge].slice(0, 2).join("") || "🏆";
  const rule = achievementRule.find((r) => r === form.get("rule")) ?? "manual";
  const count =
    rule === "shifts" || rule === "availability" || rule === "birthday_wishes"
      ? z.coerce.number().int().min(1).max(500).catch(1).parse(form.get("count"))
      : null;
  const period = rule === "shifts" ? (PERIODS.find((p) => p.id === form.get("period"))?.id ?? "school_year") : null;
  const showTypeIds =
    rule === "shifts" || rule === "first_position"
      ? [
          ...new Set(
            form
              .getAll("showTypeIds")
              .map((v) => id.safeParse(v).data)
              .filter((v): v is number => !!v),
          ),
        ]
      : [];
  const positionId = rule === "shifts" ? optionalId(form.get("positionId")) : null;
  const active = form.get("active") === "on";
  const values = { name, description, badge, rule, count, period, showTypeIds, positionId, active };
  const db = await getDb();
  let saved = achievementId;
  if (saved) await db.update(achievements).set(values).where(eq(achievements.id, saved));
  else
    [{ id: saved }] = await db
      .insert(achievements)
      .values({ ...values, createdAt: nowLocal(), departmentId: await departmentForNew() })
      .returning({ id: achievements.id });
  await audit(
    achievementId ? "achievement.changed" : "achievement.added",
    `${achievementId ? "Changed" : "Added"} the achievement ${badge} ${name}.`,
  );
  // Anyone who already earned it gets it now, not at the next hourly check.
  const unlocked = active && rule !== "manual" ? await checkAchievements({ onlyId: saved!, force: true }) : 0;
  refresh();
  return {
    ok: `${achievementId ? "Saved" : `${name} added`}.${unlocked ? ` ${unlocked} ${unlocked === 1 ? "person" : "people"} unlocked it.` : ""}`,
  };
}

export async function deleteAchievement(form: FormData) {
  await requireRole("admin");
  const achievementId = id.parse(form.get("id"));
  await requireHere(achievements, achievementId);
  const db = await getDb();
  const [gone] = await db.delete(achievements).where(eq(achievements.id, achievementId)).returning();
  if (gone) await audit("achievement.deleted", `Deleted the achievement ${gone.badge} ${gone.name} (and everyone's record of it).`);
  refresh();
}

/**
 * Gives an achievement by hand to one or more people, with an optional note they'll see. Security review
 * (2027-01-01): this was missing the department checks every other achievement action has, so an
 * administrator in one department could give or read another department's achievement.
 */
export async function giveAchievement(_prev: Result | null, form: FormData): Promise<Result> {
  const me = await requireRole("admin");
  const achievementId = optionalId(form.get("achievementId"));
  await requireHere(achievements, achievementId);
  const personIds = [
    ...new Set(
      form
        .getAll("personIds")
        .map((v) => id.safeParse(v).data)
        .filter((v): v is number => !!v),
    ),
  ];
  const note =
    String(form.get("note") ?? "")
      .trim()
      .slice(0, 300) || null;
  if (!achievementId) return { error: "Pick an achievement." };
  if (!personIds.length) return { error: "Pick who gets it." };
  await requirePeopleHere(...personIds);
  const db = await getDb();
  const [a] = await db.select().from(achievements).where(eq(achievements.id, achievementId));
  if (!a) return { error: "That achievement was deleted." };
  const names = await db.select({ id: people.id, first: people.firstName, last: people.lastName }).from(people).where(inArray(people.id, personIds));
  const had = new Set(
    (await db.select({ p: personAchievements.personId }).from(personAchievements).where(eq(personAchievements.achievementId, a.id))).map((r) => r.p),
  );
  let given = 0;
  // By hand it's once per person: someone who already has it (by hand or on their own) is skipped.
  for (const p of names) if (!had.has(p.id) && (await unlock(a, p.id, { ref: "by-hand", byId: me.id, note }))) given++;
  const who = names.map((p) => `${p.first} ${p.last}`).join(", ");
  if (given) await audit("achievement.given", `Gave ${a.badge} ${a.name} to ${who}.`);
  refresh();
  if (!given) return { error: names.length === 1 ? `${who} already has ${a.name}.` : `They already have ${a.name}.` };
  return { ok: `${a.name} given to ${given} ${given === 1 ? "person" : "people"}${given < names.length ? " (the rest already had it)" : ""}.` };
}

/**
 * Takes one achievement back from someone. Security review (2027-01-01): checks the achievement and the
 * person are both in this department, like every other staff action that reaches into another person's record.
 */
export async function removeEarned(form: FormData) {
  await requireRole("admin");
  const earnedId = id.parse(form.get("id"));
  const db = await getDb();
  const [row] = await db
    .select({ achievementId: personAchievements.achievementId, personId: personAchievements.personId })
    .from(personAchievements)
    .where(eq(personAchievements.id, earnedId));
  if (!row) return refresh();
  await requireHere(achievements, row.achievementId);
  await requirePeopleHere(row.personId);
  const [gone] = await db.delete(personAchievements).where(eq(personAchievements.id, earnedId)).returning();
  if (gone) {
    const [a] = await db.select({ name: achievements.name }).from(achievements).where(eq(achievements.id, gone.achievementId));
    const [p] = await db.select({ first: people.firstName, last: people.lastName }).from(people).where(eq(people.id, gone.personId));
    await audit("achievement.removed", `Took ${a?.name ?? "an achievement"} back from ${p ? `${p.first} ${p.last}` : "someone"}.`, {
      personId: gone.personId,
    });
  }
  refresh();
}
