import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { events, people, type NotifyEvent } from "@/db/schema";
import { notify } from "@/lib/notify";
import type { TemplateShift } from "@/lib/notify-templates";
import { schedulerScope } from "@/lib/permissions";
import { schedulerAlertIds } from "@/lib/settings";

/**
 * Tells the schedulers an administrator picked (Admin settings › Scheduling › Scheduler Alerts) when
 * someone releases a shift or asks to pick one up in the show types or positions they schedule
 * (Jake, 2026-10-21). Whoever did it isn't told about their own.
 */
export async function notifySchedulers(
  event: Extract<NotifyEvent, "released" | "pickup_asked" | "changed">,
  shift: { eventId: number; positionId: number },
  message: { subject: string; text: string; shifts?: TemplateShift[]; sender?: string },
  exceptId?: number,
) {
  const ids = (await schedulerAlertIds()).filter((id) => id !== exceptId);
  if (!ids.length) return 0;
  const db = await getDb();
  const [[game], schedulers] = await Promise.all([
    db.select({ showTypeId: events.showTypeId }).from(events).where(eq(events.id, shift.eventId)),
    db
      .select({ id: people.id })
      .from(people)
      .where(and(inArray(people.id, ids), eq(people.role, "scheduler"), eq(people.active, true), isNull(people.removedAt))),
  ]);
  let emailed = 0;
  for (const s of schedulers) {
    const scope = await schedulerScope(s.id);
    const covers = (game?.showTypeId != null && scope.showTypeIds.includes(game.showTypeId)) || scope.positionIds.includes(shift.positionId);
    if (covers && (await notify(s.id, event, { path: `/events/${shift.eventId}`, ...message })).email) emailed++;
  }
  return emailed;
}
