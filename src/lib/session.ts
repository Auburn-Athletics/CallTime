import "server-only";
import { cookies } from "next/headers";
import { getPhoto, personByScheduleToken } from "@/lib/data";

/**
 * Who is using the app, for the profile menu. Until real sign-in exists this
 * is a stand-in: signing in with an email remembers that person's private
 * schedule token in a cookie.
 */
export const SESSION_COOKIE = "crew_session";

export async function currentPerson() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const person = await personByScheduleToken(token);
  if (!person || !person.active) return null;
  const photo = await getPhoto(person.id);
  return { ...person, photoVersion: photo?.updatedAt ?? null };
}
