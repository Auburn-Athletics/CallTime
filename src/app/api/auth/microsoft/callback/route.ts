import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { people } from "@/db/schema";
import { audit } from "@/lib/audit";
import { safeNext, startSession } from "@/lib/auth";
import { emailFromCode, microsoftConfig, MS_COOKIE, redirectUri } from "@/lib/microsoft";

/**
 * Where Microsoft sends someone after they sign in (Jake, 2026-11-13). Checks this is the sign-in we started,
 * gets their email from Microsoft, and signs in the one approved, active CallTime person with that email.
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

  const email = await emailFromCode(cfg, redirectUri(url), code, saved.verifier, saved.nonce).catch(() => null);
  if (!email) return fail("failed");

  const db = await getDb();
  const matches = await db
    .select({ id: people.id, notificationsSetAt: people.notificationsSetAt, firstName: people.firstName, lastName: people.lastName })
    .from(people)
    .where(and(eq(people.approved, true), eq(people.active, true), sql`lower(${people.email}) = ${email}`))
    .limit(2);
  // Two CallTime people with one email can't be told apart, so neither is signed in this way.
  if (matches.length !== 1) return fail(matches.length ? "shared" : "unknown");
  const person = matches[0];
  await startSession(person.id);
  await audit("signin.microsoft", `${person.firstName} ${person.lastName} signed in with Microsoft.`, { personId: person.id }, person);
  const next = safeNext(saved.next);
  return NextResponse.redirect(new URL(person.notificationsSetAt ? next : `/welcome?next=${encodeURIComponent(next)}`, url));
}
