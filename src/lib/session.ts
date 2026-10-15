import "server-only";
import { cookies } from "next/headers";
import { getPhoto } from "@/lib/data";
import { getDb } from "@/db";
import { people } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session-token";

export { SESSION_COOKIE };

/** The signed-in person (active and approved), or null. */
export async function currentPerson() {
  const personId = readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!personId) return null;
  const db = await getDb();
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.id, personId), eq(people.approved, true), eq(people.active, true)));
  if (!person) return null;
  const photo = await getPhoto(person.id);
  return { ...person, photoVersion: photo?.updatedAt ?? null };
}
