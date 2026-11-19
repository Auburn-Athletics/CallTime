import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { people } from "@/db/schema";
import { audit } from "@/lib/audit";
import { safeNext, startSession } from "@/lib/auth";
import { identityFromCode, microsoftConfig, MS_COOKIE, redirectUri } from "@/lib/microsoft";
import { isUniqueViolation } from "@/lib/db-errors";

/**
 * Where Microsoft sends someone after they sign in (Jake, 2026-11-13). Checks this is the sign-in we started,
 * gets their email from Microsoft, and signs in the one approved, active CallTime person with that email.
 * Security review (2026-11-18): the person is found by their Microsoft account id (oid) once they've signed in
 * with Microsoft before; the first time, by email, and that account id is kept on them. A person tied to another
 * Microsoft account isn't signed in, even when the email matches.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const fail = (why: string) => NextResponse.redirect(new URL(`/sign-in?ms=${why}`, url));
  const cfg = microsoftConfig();
  if (!cfg) return fail("off");
  const jar = await cookies();
  const raw = jar.get(MS_COOKIE)?.value;
  jar.delete({ name: MS_COOKIE, path: "/api/auth/microsoft" });
  let saved: { state: string; nonce: string; verifier: string; next: string } | null = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {}
  const code = url.searchParams.get("code");
  if (!saved || !code || url.searchParams.get("state") !== saved.state) return fail("expired");

  const who = await identityFromCode(cfg, redirectUri(url), code, saved.verifier, saved.nonce).catch(() => null);
  if (!who) return fail("failed");

  const db = await getDb();
  const fields = {
    id: people.id,
    notificationsSetAt: people.notificationsSetAt,
    firstName: people.firstName,
    lastName: people.lastName,
    microsoftOid: people.microsoftOid,
    approved: people.approved,
    active: people.active,
    removedAt: people.removedAt,
  };
  const current = and(eq(people.approved, true), eq(people.active, true), isNull(people.removedAt));
  // Someone who signed in with this Microsoft account before.
  let [person] = await db.select(fields).from(people).where(eq(people.microsoftOid, who.oid));
  if (person && (!person.approved || !person.active || person.removedAt)) return fail("unknown");
  if (!person) {
    const matches = await db
      .select(fields)
      .from(people)
      .where(and(current, sql`lower(${people.email}) = ${who.email}`))
      .limit(2);
    // Two CallTime people with one email can't be told apart, so neither is signed in this way.
    if (matches.length !== 1) return fail(matches.length ? "shared" : "unknown");
    person = matches[0];
    // Tied to a different Microsoft account: the email alone doesn't sign them in.
    if (person.microsoftOid) return fail("bound");
    try {
      const [tied] = await db
        .update(people)
        .set({ microsoftOid: who.oid })
        .where(and(eq(people.id, person.id), isNull(people.microsoftOid)))
        .returning({ id: people.id });
      if (!tied) return fail("bound");
    } catch (error) {
      if (isUniqueViolation(error)) return fail("bound");
      throw error;
    }
  }
  await startSession(person.id);
  await audit("signin.microsoft", `${person.firstName} ${person.lastName} signed in with Microsoft.`, { personId: person.id }, person);
  const next = safeNext(saved.next);
  return NextResponse.redirect(new URL(person.notificationsSetAt ? next : `/welcome?next=${encodeURIComponent(next)}`, url));
}
