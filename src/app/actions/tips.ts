"use server";

import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { people } from "@/db/schema";
import { currentPerson } from "@/lib/session";
import { nowLocal } from "@/lib/time";

/**
 * Tab tips put away (Got It or Hide All Tips), or brought back from Profile › Appearance. Saved for the person, so
 * the card doesn't come back on another page, browser or phone (Nov 27 list, Jake).
 */
export async function setTipsHidden(hidden: boolean) {
  const me = await currentPerson();
  if (!me) return;
  const db = await getDb();
  await db
    .update(people)
    .set({ tipsHiddenAt: hidden ? nowLocal() : null })
    .where(eq(people.id, me.id));
}
