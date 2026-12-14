import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { asc, inArray } from "drizzle-orm";
import { setEmployeeTypes } from "@/lib/employee-types";
import { setPayConfig } from "@/lib/pay";
import { DEFAULT_TIME_PREFS, setTimePrefs } from "@/lib/time";
import { FEATURE_KEYS, setFeatures } from "@/lib/features";
import { parseRules, RULE_KEYS, setRules } from "@/lib/rules";
import { setCustomShowColors } from "@/lib/show-colors";
import { isDemo } from "@/lib/demo-mode";
import * as schema from "./schema";
import { migrateInSteps } from "./migrate-steps";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
/** The database or an open transaction: anything that can run queries. */
export type Queryable = Pick<Db, "select" | "insert" | "update" | "delete">;

// With DATABASE_URL set (e.g. a Supabase Postgres connection string) the app
// talks to that database. Without it, it uses an embedded Postgres (PGlite)
// stored in .data/, so the app runs locally with no setup.

async function connect(): Promise<Db> {
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  const url = process.env.DATABASE_URL;

  if (url) {
    // node-postgres sends each query in one go (parse, bind, run). The postgres
    // package asked the database for parameter types first and waited for the
    // answer, and through Supabase's pooler that wait could hang a page for good.
    // pg is a CommonJS package: its exports sit on `default` both in Next and in scripts run with tsx.
    const { Pool } = (await import("pg")).default;
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    // Idle connections close after 20 seconds (a server copy can sit idle a long time and the network may drop
    // them quietly), connecting gives up after 10 seconds, and no single query may take more than 30.
    // Any sslmode but "disable" encrypts and checks the database's certificate (security review, 2026-11).
    // Supabase signs its certificates with its own authority, so give that certificate in DATABASE_CA_CERT.
    const parsed = new URL(url);
    const sslmode = parsed.searchParams.get("sslmode");
    parsed.searchParams.delete("sslmode");
    const ssl = sslmode && sslmode !== "disable" ? sslOptions() : undefined;
    const pool = new Pool({
      connectionString: parsed.toString(),
      ssl,
      max: 5,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
      query_timeout: 30_000,
    });
    pool.on("error", (error) => console.error("Database connection dropped:", error.message));
    const db = drizzle(pool, { schema });
    try {
      // Updates normally run once, while a new version is built (scripts/migrate.ts), so server copies
      // starting together don't race to run them (2026-10-22). Here only as a backstop.
      if (process.env.SKIP_MIGRATIONS !== "1" && (await migrationsBehind(pool, migrationsFolder)))
        await migrateInSteps((folder) => migrate(db, { migrationsFolder: folder }), migrationsFolder);
    } catch (error) {
      await pool.end().catch(() => {});
      // The query wrapper hides the reason (wrong password, unknown host…) in error.cause; put it up front for the logs.
      const reason = error instanceof Error && error.cause instanceof Error ? error.cause.message : null;
      throw reason ? new Error(`Can't use the database (DATABASE_URL): ${reason}`, { cause: error }) : error;
    }
    return db as unknown as Db;
  }

  // A live server with no DATABASE_URL would quietly keep everything in a folder that disappears with it,
  // so that's refused. The demo site, an explicit ALLOW_EMBEDDED_DB=1 and `next build` (which has no database) may.
  if (!embeddedDbAllowed())
    throw new Error("DATABASE_URL is not set. A production server needs a real database (set ALLOW_EMBEDDED_DB=1 to use the embedded one anyway).");

  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dataDir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite");
  // "memory://" keeps the database in memory (tests); anything else is a folder on disk.
  if (!dataDir.startsWith("memory://")) mkdirSync(dataDir, { recursive: true });
  const db = drizzle(new PGlite(dataDir), { schema });
  await migrate(db, { migrationsFolder });
  return db as unknown as Db;
}

/** Whether the embedded database may be used: anywhere but a production server, unless that's said outright. */
export function embeddedDbAllowed(env: Record<string, string | undefined> = process.env) {
  return env.NODE_ENV !== "production" || isDemo() || env.ALLOW_EMBEDDED_DB === "1" || env.NEXT_PHASE === "phase-production-build";
}

/**
 * How to check the database's certificate. DATABASE_CA_CERT holds the certificate of the authority that signed
 * it (the PEM text, or that text base64-encoded, since some hosts mangle line breaks). Without it, the computer's
 * own list of authorities is used. DATABASE_SSL_NO_VERIFY=1 turns the check off (still encrypted), and says so loudly.
 */
export function sslOptions(env: Record<string, string | undefined> = process.env): { ca?: string; rejectUnauthorized: boolean } {
  const raw = env.DATABASE_CA_CERT?.trim();
  if (raw) {
    const ca = raw.includes("-----BEGIN") ? raw.replace(/\\n/g, "\n") : Buffer.from(raw, "base64").toString("utf8");
    if (!ca.includes("-----BEGIN CERTIFICATE-----")) throw new Error("DATABASE_CA_CERT is not a PEM certificate (or base64 of one).");
    return { ca, rejectUnauthorized: true };
  }
  if (env.DATABASE_SSL_NO_VERIFY === "1") {
    console.warn(
      "WARNING: DATABASE_SSL_NO_VERIFY=1 — the database's certificate is NOT checked, so a machine in the middle could read " +
        "or change every query. Set DATABASE_CA_CERT to the Supabase CA certificate and remove DATABASE_SSL_NO_VERIFY.",
    );
    return { rejectUnauthorized: false };
  }
  return { rejectUnauthorized: true };
}

/** Whether the database is missing any update in the drizzle folder (drizzle notes each one it ran). */
async function migrationsBehind(pool: import("pg").Pool, migrationsFolder: string) {
  const journal = JSON.parse(readFileSync(path.join(migrationsFolder, "meta", "_journal.json"), "utf8")) as { entries: { when: number }[] };
  const latest = Math.max(...journal.entries.map((e) => e.when));
  try {
    const { rows } = await pool.query<{ last: string | null }>('select max(created_at)::text as last from drizzle."__drizzle_migrations"');
    return !(Number(rows[0]?.last) >= latest);
  } catch {
    // No record of updates yet: a new database.
    return true;
  }
}

/** Brings the database up to date. For scripts/migrate.ts, which runs while a new version is built. */
export async function migrateDatabase() {
  await connect();
}

// Reuse one connection across hot reloads in development.
const globalForDb = globalThis as unknown as { dbPromise?: Promise<Db> };

// When a new version goes live, several server copies can start at once and
// run the same database update together; all but one then fail. So a failed
// connect is retried after a pause (by then the update is done and there's
// nothing left to run), and a failure is never kept, or that copy would answer
// every page with an error until it was shut down.
async function connectWithRetry(): Promise<Db> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await connect();
    } catch (error) {
      if (attempt >= 4) throw error;
      console.error(`Database connect failed (attempt ${attempt}), retrying. ${error instanceof Error ? error.message : error}`);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

export async function getDb(): Promise<Db> {
  globalForDb.dbPromise ??= connectWithRetry().catch((error) => {
    globalForDb.dbPromise = undefined;
    throw error;
  });
  const db = await globalForDb.dbPromise;
  await refreshTimePrefs(db);
  return db;
}

// The department's time zone and date and time formats (Admin settings ›
// Time and Language) are read here, at most every 30 seconds, so the time
// helpers in src/lib/time.ts have them before any page, action or job uses them.
// The on/off parts of the app (src/lib/features.ts) and the department's own numbers (src/lib/rules.ts) come along with them.
const TIME_KEYS = ["country", "timeZone", "dateFormat", "timeFormat", "weekStartsOn", ...Object.values(FEATURE_KEYS), ...Object.values(RULE_KEYS)];
const prefsState = globalThis as unknown as { timePrefsAt?: number; timePrefsLoading?: Promise<void> };
export function forgetTimePrefs() {
  prefsState.timePrefsAt = 0;
}
async function refreshTimePrefs(db: Db) {
  if (Date.now() - (prefsState.timePrefsAt ?? 0) < 30_000) return;
  prefsState.timePrefsLoading ??= (async () => {
    try {
      const [rows, types, rateTypes, shows] = await Promise.all([
        db.select().from(schema.appSettings).where(inArray(schema.appSettings.key, TIME_KEYS)),
        // Employee types and rate types (Jake, 2026-10-21) are named by the department, so they come along too.
        db.select().from(schema.employeeTypes).orderBy(asc(schema.employeeTypes.sortOrder), asc(schema.employeeTypes.id)),
        db.select().from(schema.rateTypes).orderBy(asc(schema.rateTypes.sortOrder), asc(schema.rateTypes.key)),
        db.select({ name: schema.showTypes.name, rateKey: schema.showTypes.rateKey, color: schema.showTypes.color }).from(schema.showTypes),
      ]);
      setCustomShowColors(shows.map((s) => s.color));
      setEmployeeTypes(
        types.map((t) => ({ id: t.id, name: t.name, worksLike: t.worksLike, paid: t.paid, hourLimit: t.hourLimit, kronosId: t.kronosId })),
      );
      setPayConfig({
        types: rateTypes.map((t) => ({ key: t.key, name: t.name, perHour: t.perHour })),
        showTypes: Object.fromEntries(shows.filter((s) => s.rateKey).map((s) => [s.name.trim().toLowerCase(), s.rateKey!])),
      });
      const v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
      setTimePrefs({
        country: v.country || DEFAULT_TIME_PREFS.country,
        timeZone: v.timeZone || DEFAULT_TIME_PREFS.timeZone,
        dateFormat: v.dateFormat === "dmy" || v.dateFormat === "ymd" ? v.dateFormat : "mdy",
        timeFormat: v.timeFormat === "24" ? "24" : "12",
        weekStartsOn: /^[0-6]$/.test(v.weekStartsOn ?? "") ? Number(v.weekStartsOn) : 0,
      });
      setFeatures({
        clockIn: v[FEATURE_KEYS.clockIn] !== "off",
        slack: v[FEATURE_KEYS.slack] !== "off",
        hourLimits: v[FEATURE_KEYS.hourLimits] !== "off",
        availabilityDue: v[FEATURE_KEYS.availabilityDue] !== "off" && v[FEATURE_KEYS.availability] !== "off",
        autoClockOut: v[FEATURE_KEYS.autoClockOut] !== "off",
        leave: v[FEATURE_KEYS.leave] !== "off",
        availability: v[FEATURE_KEYS.availability] !== "off",
        pickups: v[FEATURE_KEYS.pickups] !== "off",
        swaps: v[FEATURE_KEYS.swaps] !== "off",
        birthdays: v[FEATURE_KEYS.birthdays] !== "off",
        matchup: v[FEATURE_KEYS.matchup] !== "off",
        availabilityReminders:
          v[FEATURE_KEYS.availabilityReminders] !== "off" && v[FEATURE_KEYS.availabilityDue] !== "off" && v[FEATURE_KEYS.availability] !== "off",
        staffContact: v[FEATURE_KEYS.staffContact] !== "off",
        boardPhones: v[FEATURE_KEYS.boardPhones] !== "off",
        // Unlike the others this one is off until someone turns it on.
        checklists: v[FEATURE_KEYS.checklists] === "on",
        productionBooks: v[FEATURE_KEYS.productionBooks] === "on",
        earnings: v[FEATURE_KEYS.earnings] === "on",
        earningsDashboard: v[FEATURE_KEYS.earningsDashboard] === "on",
      });
      setRules(parseRules(v));
      prefsState.timePrefsAt = Date.now();
    } catch (error) {
      console.error("Time settings:", error);
    } finally {
      prefsState.timePrefsLoading = undefined;
    }
  })();
  // Every page shares this one read, so a stuck read must not hold them all: after 3 seconds they go on with the
  // settings they already have (the read itself gives up after 30, and the next page tries again).
  await Promise.race([prefsState.timePrefsLoading, new Promise((r) => setTimeout(r, 3000))]);
}

export { schema };
