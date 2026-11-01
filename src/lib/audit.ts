import "server-only";
import { and, desc, eq, ilike, lt, or, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLog } from "@/db/schema";
import { departmentForNew, inDepartment } from "@/lib/department";
import { currentPerson } from "@/lib/session";
import { nowLocal } from "@/lib/time";

type Actor = { id: number; firstName: string; lastName: string } | null;

/**
 * Records who changed what (Admin settings › Activity, and each game's
 * History). `actor` is the person acting; left out, it's whoever is signed in.
 * Never throws: a failed log entry must not undo or block the change itself.
 */
export async function audit(action: string, summary: string, refs: { eventId?: number | null; personId?: number | null } = {}, actor?: Actor) {
  try {
    const who = actor === undefined ? await currentPerson() : actor;
    const db = await getDb();
    await db.insert(auditLog).values({
      departmentId: await departmentForNew(), // an entry about a game takes the game's (migration 0056)
      at: nowLocal(),
      actorId: who?.id ?? null,
      actorName: who ? `${who.firstName} ${who.lastName}` : null,
      action,
      summary: summary.slice(0, 2000),
      eventId: refs.eventId ?? null,
      personId: refs.personId ?? null,
    });
  } catch (error) {
    console.error("Couldn't record activity", action, error);
  }
}

export type AuditEntry = typeof auditLog.$inferSelect;

/** Activity entries, newest first: everything, one game's, or one person's (as actor or subject), optionally matching text. */
export async function listAudit(opts: { eventIds?: number[]; personId?: number; q?: string; before?: number; limit?: number } = {}) {
  const db = await getDb();
  const where: (SQL | undefined)[] = [];
  if (opts.eventIds?.length) where.push(or(...opts.eventIds.map((id) => eq(auditLog.eventId, id))));
  if (opts.personId) where.push(or(eq(auditLog.personId, opts.personId), eq(auditLog.actorId, opts.personId)));
  if (opts.q) {
    const like = `%${opts.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push(or(ilike(auditLog.summary, like), ilike(auditLog.actorName, like), ilike(auditLog.action, like)));
  }
  if (opts.before) where.push(lt(auditLog.id, opts.before));
  where.push(await inDepartment(auditLog.departmentId));
  return db
    .select()
    .from(auditLog)
    .where(and(...where))
    .orderBy(desc(auditLog.id))
    .limit(opts.limit ?? 100);
}
