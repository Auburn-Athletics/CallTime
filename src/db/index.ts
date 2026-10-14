import { mkdirSync } from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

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
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    const client = postgres(url, { prepare: false });
    const db = drizzle(client, { schema });
    try {
      await migrate(db, { migrationsFolder });
    } catch (error) {
      await client.end({ timeout: 5 }).catch(() => {});
      throw error;
    }
    return db as unknown as Db;
  }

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
      console.error(`Database connect failed (attempt ${attempt}), retrying`, error);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

export function getDb(): Promise<Db> {
  globalForDb.dbPromise ??= connectWithRetry().catch((error) => {
    globalForDb.dbPromise = undefined;
    throw error;
  });
  return globalForDb.dbPromise;
}

export { schema };
