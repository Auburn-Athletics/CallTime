import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Runs the database updates in steps (2026-11-01). Drizzle runs every update that's due in one
 * transaction, and Postgres won't let a new enum value (ALTER TYPE … ADD VALUE) be used in the
 * transaction that added it. A brand-new database (a new school's site) has every update due at once,
 * so it failed at 0042 using 'psc' from 0030. Stopping after each update that adds an enum value lets
 * each one commit first. Updates already run are skipped, so this does nothing extra on a live site.
 */
export async function migrateInSteps(run: (folder: string) => Promise<void>, migrationsFolder: string) {
  const journalFile = path.join(migrationsFolder, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalFile, "utf8")) as { entries: { idx: number; tag: string }[] };
  const stops = journal.entries.filter((e) => /ADD VALUE/i.test(readFileSync(path.join(migrationsFolder, `${e.tag}.sql`), "utf8"))).map((e) => e.idx);
  for (const stop of stops) {
    const dir = mkdtempSync(path.join(tmpdir(), "migrations-"));
    try {
      cpSync(migrationsFolder, dir, { recursive: true });
      writeFileSync(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.idx <= stop) }));
      await run(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  await run(migrationsFolder);
}
