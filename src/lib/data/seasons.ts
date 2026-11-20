import { asc, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { seasonTemplates } from "@/db/schema";
import { listShowTypes } from "./catalog";

export type SeasonTemplateRow = typeof seasonTemplates.$inferSelect;

/** Season Templates (Jake, 2026-11-20) for this department's show types, by name. */
export async function listSeasonTemplates(): Promise<SeasonTemplateRow[]> {
  const types = await listShowTypes();
  if (!types.length) return [];
  const db = await getDb();
  return db
    .select()
    .from(seasonTemplates)
    .where(
      inArray(
        seasonTemplates.showTypeId,
        types.map((t) => t.id),
      ),
    )
    .orderBy(sql`lower(${seasonTemplates.name})`, asc(seasonTemplates.id));
}
