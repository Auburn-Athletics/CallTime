import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

// The index migration adds a one-open-clock-in rule. A live database might
// already have someone on the clock twice; the migration must close the extra
// clock-ins rather than fail (which would stop the app from starting).

const folder = path.join(__dirname, "..", "drizzle");
const files = readdirSync(folder)
  .filter((f) => f.endsWith(".sql"))
  .sort();
const run = async (db: PGlite, file: string) => {
  for (const statement of readFileSync(path.join(folder, file), "utf8").split("--> statement-breakpoint"))
    if (statement.trim()) await db.exec(statement);
};

describe("0025 migration", () => {
  it("closes duplicate open clock-ins, keeping the latest", async () => {
    const db = new PGlite();
    const target = files.findIndex((f) => f.startsWith("0025_"));
    for (const f of files.slice(0, target)) await run(db, f);
    await db.exec(`
      insert into people (first_name, last_name, email) values ('Ann', 'Tester', 'ann@example.edu'), ('Ben', 'Tester', 'ben@example.edu');
      insert into time_punches (person_id, clock_in, clock_out) values
        (1, '2026-10-01 08:00:00', null),
        (1, '2026-10-01 09:00:00', null),
        (1, '2026-09-30 08:00:00', '2026-09-30 12:00:00'),
        (2, '2026-10-01 10:00:00', null);
    `);
    await run(db, files[target]);
    const { rows } = await db.query<{ id: number; person_id: number; clock_out: string | null; notes: string | null }>(
      "select id, person_id, clock_out::text, notes from time_punches order by id",
    );
    expect(rows.map((r) => [r.id, r.clock_out])).toEqual([
      [1, "2026-10-01 08:00:00"],
      [2, null],
      [3, "2026-09-30 12:00:00"],
      [4, null],
    ]);
    expect(rows[0].notes).toContain("Closed automatically");
    await expect(db.exec("insert into time_punches (person_id, clock_in) values (2, '2026-10-02 08:00:00')")).rejects.toThrow(
      /time_punches_one_open/,
    );
  });
});
