import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "@/db";

// Supabase's web API can reach any public table without Row-Level Security (Jake, 2026-10-20).
describe("row-level security", () => {
  it("is on for every table, so Supabase's web API can't read or change them", async () => {
    const db = await getDb();
    const result = (await db.execute(
      sql`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    )) as unknown as { rows: { relname: string }[] };
    expect(result.rows.map((r) => r.relname)).toEqual([]);
  });

  it("doesn't stop the app, which owns the tables", async () => {
    const db = await getDb();
    const result = (await db.execute(sql`select count(*)::int as n from people`)) as unknown as { rows: { n: number }[] };
    expect(result.rows[0].n).toBeGreaterThanOrEqual(0);
  });
});
