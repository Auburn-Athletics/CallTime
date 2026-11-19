import "server-only";
import { cookies } from "next/headers";
import { getPhoto } from "@/lib/data";
import { getDb } from "@/db";
import { people } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { PRIVILEGED_MAX_DAYS, readSession, SESSION_COOKIE, type Session } from "@/lib/session-token";

export { SESSION_COOKIE };

/**
 * Whether a checked session still holds for this person: it carries their current session version
 * (raised by Sign Out Everywhere, a new password and so on), and an administrator's or scheduler's
 * is no older than PRIVILEGED_MAX_DAYS (security review, 2026-11-18).
 */
export function sessionHolds(session: Session, person: { sessionVersion: number; role: string }, now = Date.now()) {
  if (session.version !== person.sessionVersion) return false;
  if (person.role !== "employee" && now - session.startedAt > PRIVILEGED_MAX_DAYS * 86_400_000) return false;
  return true;
}

/** The person signed in on this browser (active, approved, and the sign-in not ended), or null. */
export async function sessionPerson() {
  const session = readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const db = await getDb();
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.id, session.personId), eq(people.approved, true), eq(people.active, true)));
  return person && sessionHolds(session, person) ? person : null;
}

/** The signed-in person (active and approved), or null. */
export async function currentPerson() {
  const person = await sessionPerson();
  if (!person) return null;
  const photo = await getPhoto(person.id);
  return { ...person, photoVersion: photo?.updatedAt ?? null };
}
