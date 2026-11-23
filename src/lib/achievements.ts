import "server-only";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { inDepartment } from "@/lib/department";
import { type AchievementRule, achievements, appSettings, birthdayWishes, people, personAchievements, positions, showTypes } from "@/db/schema";
import { historyWorked, lateAvailability, punchesBetween, scheduledHours } from "@/lib/data";
import { features } from "@/lib/features";
import { notify } from "@/lib/notify";
import { availabilityDueDates } from "@/lib/settings";
import { addDays, nowLocal, today } from "@/lib/time";
import { ruleText, schoolYear } from "@/lib/achievement-rules";

/** Unlocks this recent are announced to the person; older ones (say, past work when an achievement is first made) arrive quietly. */
const ANNOUNCE_DAYS = 7;

export type Achievement = typeof achievements.$inferSelect & { holders: number; ruleText: string };

/** Staff › Achievements: every achievement, with how many people have it and what unlocks it. */
export async function listAchievements(): Promise<Achievement[]> {
  const db = await getDb();
  const [rows, counts, types, posList] = await Promise.all([
    db
      .select()
      .from(achievements)
      .where(await inDepartment(achievements.departmentId))
      .orderBy(desc(achievements.active), asc(achievements.name)),
    db
      .select({ id: personAchievements.achievementId, n: sql<number>`count(distinct ${personAchievements.personId})::int` })
      .from(personAchievements)
      .groupBy(personAchievements.achievementId),
    db.select({ id: showTypes.id, name: showTypes.name }).from(showTypes),
    db.select({ id: positions.id, name: positions.name }).from(positions),
  ]);
  const count = new Map(counts.map((c) => [c.id, c.n]));
  const typeName = new Map(types.map((t) => [t.id, t.name]));
  const posName = new Map(posList.map((p) => [p.id, p.name]));
  return rows.map((a) => ({
    ...a,
    holders: count.get(a.id) ?? 0,
    ruleText: ruleText(a, {
      showTypes: a.showTypeIds.map((id) => typeName.get(id)).filter((n): n is string => !!n),
      position: a.positionId ? posName.get(a.positionId) : null,
    }),
  }));
}

export type EarnedAchievement = {
  id: number;
  achievementId: number;
  name: string;
  description: string | null;
  badge: string;
  detail: string | null;
  note: string | null;
  awardedAt: string;
  awardedBy: string | null;
};

const earnedColumns = {
  id: personAchievements.id,
  achievementId: personAchievements.achievementId,
  name: achievements.name,
  description: achievements.description,
  badge: achievements.badge,
  detail: personAchievements.detail,
  note: personAchievements.note,
  awardedAt: personAchievements.awardedAt,
  awardedBy: sql<
    string | null
  >`(select ${people.firstName} || ' ' || ${people.lastName} from ${people} where ${people.id} = ${personAchievements.awardedById})`,
};

/** Someone's achievements, newest first. */
export async function achievementsOf(personId: number): Promise<EarnedAchievement[]> {
  const db = await getDb();
  return db
    .select(earnedColumns)
    .from(personAchievements)
    .innerJoin(achievements, eq(achievements.id, personAchievements.achievementId))
    .where(eq(personAchievements.personId, personId))
    .orderBy(desc(personAchievements.awardedAt), desc(personAchievements.id));
}

/** The latest unlocks across the department, for Staff › Achievements. */
export async function recentUnlocks(limit = 15) {
  const db = await getDb();
  return db
    .select({ ...earnedColumns, personId: personAchievements.personId, firstName: people.firstName, lastName: people.lastName })
    .from(personAchievements)
    .innerJoin(achievements, eq(achievements.id, personAchievements.achievementId))
    .innerJoin(people, eq(people.id, personAchievements.personId))
    .where(isNull(people.removedAt))
    .orderBy(desc(personAchievements.awardedAt), desc(personAchievements.id))
    .limit(limit);
}

/**
 * Admin settings › Achievements (Jake, 2026-10-29): everyone on staff and every achievement they've
 * earned, newest first, for the achievement tracker.
 */
export async function achievementTracker() {
  const db = await getDb();
  const [staff, earned] = await Promise.all([
    db
      .select({ id: people.id, firstName: people.firstName, lastName: people.lastName })
      .from(people)
      .where(and(eq(people.active, true), eq(people.approved, true), isNull(people.removedAt)))
      .orderBy(asc(people.lastName), asc(people.firstName)),
    db
      .select({ ...earnedColumns, personId: personAchievements.personId })
      .from(personAchievements)
      .innerJoin(achievements, eq(achievements.id, personAchievements.achievementId))
      .orderBy(desc(personAchievements.awardedAt), desc(personAchievements.id)),
  ]);
  return staff.map((p) => ({ ...p, earned: earned.filter((e) => e.personId === p.id) }));
}

/** Gives an achievement once (per ref), and tells the person when it's news. Returns whether it was new. */
export async function unlock(
  a: { id: number; name: string; badge: string },
  personId: number,
  opts: { ref?: string; detail?: string | null; at?: string; byId?: number | null; note?: string | null; announce?: boolean },
) {
  const db = await getDb();
  const [row] = await db
    .insert(personAchievements)
    .values({
      achievementId: a.id,
      personId,
      ref: opts.ref ?? "",
      detail: opts.detail ?? null,
      awardedAt: nowLocal(),
      awardedById: opts.byId ?? null,
      note: opts.note ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: personAchievements.id });
  if (row && opts.announce !== false)
    await notify(personId, "achievement", {
      subject: `${a.badge} Achievement unlocked: ${a.name}`,
      text: `You unlocked ${a.name}${opts.detail ? ` (${opts.detail})` : ""}.${opts.note ? ` ${opts.note}` : ""} See all of yours in your profile.`,
      path: "/profile#achievements",
    }).catch((e) => console.error("Achievement notice failed:", e));
  return !!row;
}

type Worked = {
  shiftId: number;
  personId: number;
  positionId: number;
  positionName: string;
  showTypeId: number | null;
  showTypeName: string | null;
  endsAt: string;
  /** Worked before CallTime and imported from Humanity (Work History): counts, but is never announced. */
  imported?: boolean;
};

/** Shifts people worked from a day up to now: published and over, and clocked in for when employees clock in. */
async function workedShifts(fromDay: string): Promise<Worked[]> {
  const now = nowLocal();
  const until = addDays(today(), 1);
  const [scheduled, punches, before] = await Promise.all([
    scheduledHours(fromDay, until),
    features().clockIn ? punchesBetween(addDays(fromDay, -1), until, { finishedOnly: true }) : null,
    historyWorked(fromDay),
  ]);
  const clocked = punches && new Set(punches.map((p) => p.shiftId).filter(Boolean));
  return [
    ...scheduled
      .filter((s) => s.published && s.endsAt <= now && (!clocked || clocked.has(s.shiftId)))
      .map((s) => ({
        shiftId: s.shiftId,
        personId: s.personId,
        positionId: s.positionId,
        positionName: s.positionName,
        showTypeId: s.showTypeId,
        showTypeName: s.showTypeName,
        endsAt: s.endsAt,
      })),
    // Imported shifts only count toward a position when their position matched one of CallTime's.
    ...before.map((h) => ({
      shiftId: -h.id,
      personId: h.personId,
      positionId: h.positionId ?? -1,
      positionName: h.positionName,
      showTypeId: h.showTypeId,
      showTypeName: h.showTypeName || null,
      endsAt: h.endsAt,
      imported: true,
    })),
  ];
}

/**
 * Unlocks the automatic achievements everyone has earned (Jake, 2026-10-26). Runs with the
 * reminders at most once an hour, and right after an administrator saves an achievement
 * (`onlyId`, `force`). Returns how many were unlocked.
 */
export async function checkAchievements(opts: { onlyId?: number; force?: boolean; rule?: AchievementRule; quiet?: boolean } = {}) {
  const db = await getDb();
  const now = nowLocal();
  if (!opts.force) {
    const hourAgo = new Date(Date.parse(`${now.replace(" ", "T")}Z`) - 3_600_000).toISOString().slice(0, 19).replace("T", " ");
    const [claimed] = await db
      .insert(appSettings)
      .values({ key: "achievementsCheckedAt", value: now })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: now }, setWhere: sql`${appSettings.value} < ${hourAgo}` })
      .returning();
    if (!claimed) return 0;
  }
  const list = (
    await db
      .select()
      .from(achievements)
      .where(
        and(
          eq(achievements.active, true),
          opts.onlyId ? eq(achievements.id, opts.onlyId) : undefined,
          opts.rule ? eq(achievements.rule, opts.rule) : undefined,
        ),
      )
  ).filter((a) => a.rule !== "manual");
  if (!list.length) return 0;
  const day = today();
  const recent = `${addDays(day, -ANNOUNCE_DAYS)} 00:00:00`;
  const staff = await db
    .select({ id: people.id, joinedOn: people.joinedOn })
    .from(people)
    .where(and(eq(people.active, true), eq(people.approved, true), isNull(people.removedAt)));
  const current = new Set(staff.map((p) => p.id));
  const liveTypes = new Set((await db.select({ id: showTypes.id }).from(showTypes)).map((t) => t.id));
  let unlocked = 0;

  const needsAllTime = list.some((a) => a.rule === "first_position" || (a.rule === "shifts" && a.period === "all_time"));
  const needsYear = list.some((a) => a.rule === "shifts" && a.period !== "all_time");
  const year = schoolYear(day);
  const yearStart = [year.from, `${day.slice(0, 4)}-01-01`].sort()[0];
  const allWorked = needsAllTime ? await workedShifts("2000-01-01") : needsYear ? await workedShifts(yearStart) : [];
  // Skip what people already have, so an hourly check doesn't try them all again.
  const have = new Set(
    (
      await db.select({ a: personAchievements.achievementId, p: personAchievements.personId, r: personAchievements.ref }).from(personAchievements)
    ).map((h) => `${h.a}:${h.p}:${h.r}`),
  );
  // After a Work History import (`quiet`), whatever it unlocks arrives without a notice.
  const give = async (a: (typeof list)[number], personId: number, o: Parameters<typeof unlock>[2]) =>
    !have.has(`${a.id}:${personId}:${o.ref ?? ""}`) && (await unlock(a, personId, opts.quiet ? { ...o, announce: false } : o));

  for (const a of list) {
    // A show type deleted since is left out; with none left the achievement counts any show type.
    const types = new Set(a.showTypeIds.filter((id) => liveTypes.has(id)));
    const typeOk = (w: Worked) => !types.size || (w.showTypeId != null && types.has(w.showTypeId));
    if (a.rule === "shifts") {
      const from = a.period === "all_time" ? "0000" : a.period === "calendar_year" ? `${day.slice(0, 4)}-01-01` : year.from;
      const ref = a.period === "all_time" ? "" : a.period === "calendar_year" ? day.slice(0, 4) : year.key;
      const need = Math.max(1, a.count ?? 1);
      const byPerson = new Map<number, Worked[]>();
      for (const w of allWorked) {
        if (w.endsAt < from || !current.has(w.personId)) continue;
        if (!typeOk(w) || (a.positionId && w.positionId !== a.positionId)) continue;
        byPerson.set(w.personId, [...(byPerson.get(w.personId) ?? []), w]);
      }
      for (const [personId, shifts] of byPerson) {
        if (shifts.length < need) continue;
        const reached = [...shifts].sort((x, y) => x.endsAt.localeCompare(y.endsAt))[need - 1];
        const detail = ref ? (a.period === "calendar_year" ? ref : `${ref} school year`) : null;
        if (await give(a, personId, { ref, detail, announce: !reached.imported && reached.endsAt >= recent })) unlocked++;
      }
    } else if (a.rule === "first_position") {
      const first = new Map<string, Worked>();
      for (const w of [...allWorked].sort((x, y) => x.endsAt.localeCompare(y.endsAt))) {
        if (!current.has(w.personId) || !typeOk(w)) continue;
        const key = `${w.personId}:${w.positionId}`;
        if (!first.has(key)) first.set(key, w);
      }
      for (const w of first.values()) {
        if (w.positionId < 0) continue;
        const detail = `${w.positionName}${types.size && w.showTypeName ? ` on ${w.showTypeName}` : ""}`;
        if (await give(a, w.personId, { ref: String(w.positionId), detail, announce: !w.imported && w.endsAt >= recent })) unlocked++;
      }
    } else if (a.rule === "availability") {
      if (!features().availability || !features().availabilityDue) continue;
      const need = Math.max(1, a.count ?? 1);
      const dates = await availabilityDueDates();
      const months = Object.keys(dates)
        .filter((m) => dates[m] < day)
        .sort()
        .slice(-need);
      if (months.length < need) continue;
      const late = new Set<number>();
      for (const m of months) for (const r of await lateAvailability(dates[m], m)) late.add(r.personId);
      const lastDue = dates[months.at(-1)!];
      for (const p of staff) {
        // They had to be here for every one of those due dates.
        if (late.has(p.id) || p.joinedOn > dates[months[0]]) continue;
        if (await give(a, p.id, { announce: `${lastDue} 23:59:59` >= recent })) unlocked++;
      }
    } else if (a.rule === "birthday_wishes") {
      const need = Math.max(1, a.count ?? 1);
      const sent = await db
        .select({
          personId: birthdayWishes.fromPersonId,
          n: sql<number>`count(*)::int`,
          reached: sql<string>`to_char(max(${birthdayWishes.wishedAt}), 'YYYY-MM-DD HH24:MI:SS')`,
        })
        .from(birthdayWishes)
        .groupBy(birthdayWishes.fromPersonId);
      for (const s of sent) {
        if (s.n < need || !current.has(s.personId)) continue;
        if (await give(a, s.personId, { announce: s.reached >= recent })) unlocked++;
      }
    }
  }
  return unlocked;
}
