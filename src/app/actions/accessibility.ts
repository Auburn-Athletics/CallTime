"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { people } from "@/db/schema";
import { currentPerson } from "@/lib/session";
import { parseAccess, TEXT_SIZES, TIMER_MODES } from "@/lib/accessibility";
import { revalidatePath } from "next/cache";

const input = z.object({
  textSize: z.enum(TEXT_SIZES.map((t) => t.id) as [string, ...string[]]),
  highContrast: z.boolean(),
  theme: z.enum(["system", "light", "dark"]),
  reducedMotion: z.boolean(),
  timers: z.enum(TIMER_MODES.map((t) => t.id) as [string, ...string[]]),
});

/**
 * Accessibility Settings (Dec 7 list, Jake): saved for the signed-in person only, so each employee picks their own.
 * Not written to the activity log: it's a personal display choice, nothing an administrator needs to see.
 */
export async function saveAccessibility(raw: unknown): Promise<{ ok?: string; error?: string }> {
  const me = await currentPerson();
  if (!me) return { error: "Sign in to save your settings." };
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { error: "Those settings didn't save. Try again." };
  const clean = parseAccess(JSON.stringify(parsed.data));
  const db = await getDb();
  await db
    .update(people)
    .set({ a11yPrefs: JSON.stringify(clean) })
    .where(eq(people.id, me.id));
  revalidatePath("/", "layout");
  return { ok: "Accessibility settings saved." };
}
