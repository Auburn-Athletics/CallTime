import "server-only";
import { eq, getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { forgetTimePrefs, getDb, type Db } from "@/db";
import { appSettings, departments, people } from "@/db/schema";
import { seedSampleDepartment } from "@/lib/sample-data";
import { isDemo } from "@/lib/demo-mode";
import { today } from "@/lib/time";

/**
 * The demo site for prospective customers (Jake, 2026-10-15): the same app on
 * its own Vercel project and database, with DEMO_MODE=1. It fills itself with
 * the made-up sample department, starts fresh every day, signs people in with
 * one tap per role, and sends no email or push. Never set DEMO_MODE on
 * Auburn's site: starting fresh wipes the database.
 */
export { isDemo };

const RESET_KEY = "demoSeededOn";
// The day this server last saw fresh demo data, so most requests skip the check.
let freshOn: string | null = null;

/** Wipes every table and loads the sample department again. One server at a time; the others wait, then see it done. */
async function reset(db: Db, day: string, force: boolean) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(727274)`);
    const [seeded] = await tx.select().from(appSettings).where(eq(appSettings.key, RESET_KEY));
    if (!force && seeded?.value === day) return;
    // A database the demo never filled is someone's real one (DATABASE_URL pointed at the wrong project): never wipe it.
    if (!seeded) {
      const [anyone] = await tx.select({ id: people.id }).from(people).limit(1);
      if (anyone)
        throw new Error(
          "DEMO_MODE is on, but DATABASE_URL points at a database with real data, so the demo will not wipe it. Use the demo database.",
        );
    }
    // Only CallTime's own tables: anything else someone keeps in this database is left alone.
    const names = (Object.values(schema) as unknown[]).flatMap((t) => (is(t, PgTable) ? [`"${getTableName(t)}"`] : []));
    if (names.length) await tx.execute(sql.raw(`TRUNCATE ${names.join(", ")} RESTART IDENTITY CASCADE`));
    // The wipe empties departments too; the sample data is department 1 (departments plan, phase 1).
    await tx.insert(departments).values({ name: "Sports Production" }); // id 1, after RESTART IDENTITY
    await seedSampleDepartment(tx as unknown as Db);
    await tx.execute(
      sql`insert into department_members (department_id, person_id, role, custom_role_id) select 1, id, role, custom_role_id from people on conflict do nothing`,
    );
    await tx.insert(appSettings).values({ key: RESET_KEY, value: day });
  });
  forgetTimePrefs();
}

/** On the demo site, makes sure today's fresh sample data is loaded (the first visit each day starts it over). */
export async function ensureDemoData() {
  if (!isDemo()) return;
  const day = today();
  if (freshOn === day) return;
  await reset(await getDb(), day, false);
  freshOn = day;
}

/** Starts the demo over right now (the banner's Reset button, for administrators). */
export async function resetDemoNow() {
  if (!isDemo()) return;
  const day = today();
  await reset(await getDb(), day, true);
  freshOn = day;
}
