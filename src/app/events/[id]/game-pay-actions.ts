"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { eventPayRates, events, positions } from "@/db/schema";
import { audit } from "@/lib/audit";
import { inDepartment } from "@/lib/department";
import { money, parseRate } from "@/lib/money";
import { requirePower } from "@/lib/permissions";

// Pay for This Game (Jake, 2026-10-29): a different rate for a position on one game,
// such as extra pay over a holiday or school break. Blank goes back to the usual rate.

type Result = { error?: string; ok?: string } | null;

export async function saveGamePay(_prev: Result, form: FormData): Promise<NonNullable<Result>> {
  await requirePower("payroll");
  const eventId = Number(form.get("eventId"));
  const db = await getDb();
  const [game] = await db
    .select({ id: events.id, title: events.title })
    .from(events)
    .where(and(eq(events.id, eventId), await inDepartment(events.departmentId)));
  if (!game) return { error: "That game no longer exists." };
  const names = new Map((await db.select({ id: positions.id, name: positions.name }).from(positions)).map((p) => [p.id, p.name]));
  const changes: { positionId: number; cents: number | null }[] = [];
  for (const raw of form.getAll("positionId")) {
    const positionId = Number(raw);
    if (!names.has(positionId)) continue;
    const cents = parseRate(String(form.get(`rate_${positionId}`) ?? ""));
    if (cents === undefined) return { error: `Enter the ${names.get(positionId)} rate as dollars and cents, like 20.00.` };
    changes.push({ positionId, cents });
  }
  const said: string[] = [];
  for (const { positionId, cents } of changes) {
    const [had] = await db
      .select()
      .from(eventPayRates)
      .where(and(eq(eventPayRates.eventId, eventId), eq(eventPayRates.positionId, positionId)));
    if ((had?.rateCents ?? null) === cents) continue;
    if (cents == null) {
      await db.delete(eventPayRates).where(and(eq(eventPayRates.eventId, eventId), eq(eventPayRates.positionId, positionId)));
      said.push(`${names.get(positionId)} back to the usual rate`);
    } else {
      await db
        .insert(eventPayRates)
        .values({ eventId, positionId, rateCents: cents })
        .onConflictDoUpdate({ target: [eventPayRates.eventId, eventPayRates.positionId], set: { rateCents: cents } });
      said.push(`${names.get(positionId)} ${money(cents)}`);
    }
  }
  if (!said.length) return { ok: "Nothing changed." };
  await audit("pay.game_rate", `Pay for This Game on ${game.title}: ${said.join(", ")}.`, { eventId });
  revalidatePath("/", "layout");
  return { ok: "Saved the pay for this game." };
}
