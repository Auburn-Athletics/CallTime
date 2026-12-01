import { rules } from "@/lib/rules";
import "server-only";
import { and, asc, eq, gte, inArray, isNotNull, lt, lte, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { inDepartment } from "@/lib/department";
import { events, people, personPhotos, positions, shifts, shiftSwaps, unavailability } from "@/db/schema";
import { blocks } from "@/lib/availability";
import { listPeople, slotsBetween } from "@/lib/data";
import { worksAt } from "@/lib/people";
import { personLimit, weeklyLimits } from "@/lib/settings";
import { addDays, formatShortDay, formatTime, hoursBetween, nowLocal, weekStart } from "@/lib/time";

/** How far ahead someone can look for a shift to swap with. */
/** How many days ahead a swap can reach: Admin settings › Scheduling, 60 by default (Jake, 2026-11-01). */
export const swapDays = () => rules().swapDays;

export type SwapShift = {
  id: number;
  eventId: number;
  positionId: number;
  personId: number | null;
  startsAt: string;
  endsAt: string;
  publishedAt: string | null;
  releasedAt: string | null;
  showTypeId: number | null;
  title: string;
  positionName: string;
};

const shiftCols = {
  id: shifts.id,
  eventId: shifts.eventId,
  positionId: shifts.positionId,
  personId: shifts.personId,
  startsAt: shifts.startsAt,
  endsAt: shifts.endsAt,
  publishedAt: shifts.publishedAt,
  releasedAt: shifts.releasedAt,
  showTypeId: events.showTypeId,
  title: events.title,
  positionName: positions.name,
};

/** Published, upcoming, crewed shifts starting in [fromAt, toAt) (or the ones with these ids). */
async function loadShifts(where: { fromAt: string; toAt: string } | { ids: number[] }) {
  const db = await getDb();
  return db
    .select(shiftCols)
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .where(
      "ids" in where
        ? inArray(shifts.id, where.ids.length ? where.ids : [0])
        : and(
            gte(shifts.startsAt, where.fromAt),
            lt(shifts.startsAt, where.toAt),
            isNotNull(shifts.personId),
            inArray(shifts.status, ["offered", "confirmed"]),
          ),
    )
    .orderBy(asc(shifts.startsAt), asc(shifts.id));
}

/**
 * Everything needed to tell whether two people can trade shifts: the roster,
 * weekly limits, every crewed shift around those dates (for overlaps and
 * weekly hours), days off and unavailable times.
 */
async function swapContext(fromDay: string, toDay: string) {
  const db = await getDb();
  const weekFrom = weekStart(fromDay);
  const weekTo = addDays(weekStart(toDay), 7);
  const [roster, limits, around, offDays, slots] = await Promise.all([
    listPeople(),
    weeklyLimits(),
    loadShifts({ fromAt: `${addDays(weekFrom, -1)} 00:00:00`, toAt: `${addDays(weekTo, 1)} 00:00:00` }),
    db
      .select({ personId: unavailability.personId, day: unavailability.day })
      .from(unavailability)
      .where(and(gte(unavailability.day, weekFrom), lte(unavailability.day, weekTo))),
    slotsBetween(weekFrom, weekTo),
  ]);
  return { person: new Map(roster.map((p) => [p.id, p])), limits, around, offDays, slots };
}
type Context = Awaited<ReturnType<typeof swapContext>>;

/**
 * Whether `personId` can work `take` once they've given up `give`: approved for
 * its position and show type, not unavailable then, not on another shift at the
 * same time or on the same game, and still under their weekly hour limit.
 */
function canTake(ctx: Context, personId: number, take: SwapShift, give: SwapShift) {
  return whyNot(ctx, personId, take, give) == null;
}

/** Why `personId` can't work `take` after giving up `give`, in a few words; null when they can. */
function whyNot(ctx: Context, personId: number, take: SwapShift, give: SwapShift): string | null {
  const p = ctx.person.get(personId);
  if (!p) return "they're no longer on the staff list";
  const who = p.firstName;
  if (!worksAt(p, take.positionId, take.showTypeId, take.startsAt)) return `${who} isn't approved for ${take.positionName} on that show`;
  const days = new Set<string>();
  for (let d = take.startsAt.slice(0, 10); `${d} 00:00:00` < take.endsAt; d = addDays(d, 1)) days.add(d);
  if (ctx.offDays.some((u) => u.personId === personId && days.has(u.day))) return `${who} marked that day unavailable`;
  if (ctx.slots.some((s) => s.personId === personId && blocks(s, take.startsAt, take.endsAt))) return `${who} is unavailable then`;
  const mine = ctx.around.filter((s) => s.personId === personId && s.id !== give.id);
  if (mine.some((s) => s.eventId === take.eventId)) return `${who} is already on that game`;
  if (mine.some((s) => s.startsAt < take.endsAt && s.endsAt > take.startsAt)) return `${who} has another shift at that time`;
  const limit = personLimit(p, ctx.limits, take.startsAt.slice(0, 10));
  if (limit == null) return null;
  const week = weekStart(take.startsAt.slice(0, 10));
  const hours = mine.filter((s) => weekStart(s.startsAt.slice(0, 10)) === week).reduce((n, s) => n + hoursBetween(s.startsAt, s.endsAt), 0);
  return hours + hoursBetween(take.startsAt, take.endsAt) <= limit + 1e-9 ? null : `${who} would go over their weekly hour limit`;
}

/** A shift either person can still trade: published, not started, not released, and still theirs. */
const tradable = (s: SwapShift, now: string, personId: number) => s.personId === personId && !!s.publishedAt && !s.releasedAt && s.startsAt > now;

/** Whether the two people on these shifts can trade them, each taking the other's. */
export async function canSwap(mine: SwapShift, theirs: SwapShift, now: string) {
  return (await swapProblem(mine, theirs, now)) == null;
}

/** What stops the two people on these shifts from trading them, in a few words; null when they can (Nov 27 list). */
export async function swapProblem(mine: SwapShift, theirs: SwapShift, now: string): Promise<string | null> {
  if (!mine.personId || !theirs.personId || mine.personId === theirs.personId) return "a shift no longer has the same person on it";
  if (mine.startsAt <= now || theirs.startsAt <= now) return "one of the shifts has started";
  if (mine.releasedAt || theirs.releasedAt) return "one of the shifts was released";
  if (!mine.publishedAt || !theirs.publishedAt) return "one of the shifts isn't published";
  if (mine.eventId === theirs.eventId) return "both shifts are on the same game";
  const [a, b] = [mine.startsAt, theirs.startsAt].sort();
  const ctx = await swapContext(a.slice(0, 10), b.slice(0, 10));
  return whyNot(ctx, theirs.personId, mine, theirs) ?? whyNot(ctx, mine.personId, theirs, mine);
}

export async function swapShift(id: number) {
  const [s] = await loadShifts({ ids: [id] });
  return s ?? null;
}

export type SwapOption = SwapShift & { personName: string; firstName: string; lastName: string; photoVersion: string | null };

/** Coworkers' shifts in the next swapDays() days that the person could trade `mineId` for, both ways allowed. */
export async function swapOptions(personId: number, mineId: number, now: string): Promise<SwapOption[] | null> {
  const mine = await swapShift(mineId);
  if (!mine || !tradable(mine, now, personId)) return null;
  const today = now.slice(0, 10);
  const end = addDays(today, swapDays());
  const ctx = await swapContext(today, end);
  const db = await getDb();
  const photos = new Map(
    (await db.select({ personId: personPhotos.personId, updatedAt: personPhotos.updatedAt }).from(personPhotos)).map((p) => [
      p.personId,
      p.updatedAt,
    ]),
  );
  return ctx.around
    .filter(
      (s) => s.personId && s.personId !== personId && s.startsAt < `${end} 00:00:00` && tradable(s, now, s.personId) && s.eventId !== mine.eventId,
    )
    .filter((s) => canTake(ctx, s.personId!, mine, s) && canTake(ctx, personId, s, mine))
    .map((s) => {
      const p = ctx.person.get(s.personId!)!;
      return { ...s, personName: p.name, firstName: p.firstName, lastName: p.lastName, photoVersion: photos.get(p.id) ?? null };
    });
}

export type SwapRow = {
  id: number;
  status: (typeof shiftSwaps.$inferSelect)["status"];
  note: string | null;
  createdAt: string;
  requester: { id: number; firstName: string; lastName: string };
  partner: { id: number; firstName: string; lastName: string };
  from: SwapShift;
  to: SwapShift;
};

/** Swaps still in play (asked or accepted): for one person (either side), or all of them for administrators. */
export async function openSwaps(opts: { personId?: number; status?: "asked" | "accepted" } = {}): Promise<SwapRow[]> {
  const db = await getDb();
  const asker = alias(people, "asker");
  const partner = alias(people, "partner");
  const rows = await db
    .select({
      id: shiftSwaps.id,
      status: shiftSwaps.status,
      note: shiftSwaps.note,
      createdAt: shiftSwaps.createdAt,
      fromShiftId: shiftSwaps.fromShiftId,
      toShiftId: shiftSwaps.toShiftId,
      requester: { id: asker.id, firstName: asker.firstName, lastName: asker.lastName },
      partner: { id: partner.id, firstName: partner.firstName, lastName: partner.lastName },
    })
    .from(shiftSwaps)
    .innerJoin(asker, eq(asker.id, shiftSwaps.requesterId))
    .innerJoin(partner, eq(partner.id, shiftSwaps.partnerId))
    .where(
      and(
        opts.status ? eq(shiftSwaps.status, opts.status) : inArray(shiftSwaps.status, ["asked", "accepted"]),
        // Someone's own swaps in any department; the administrators' list is this department's.
        opts.personId
          ? or(eq(shiftSwaps.requesterId, opts.personId), eq(shiftSwaps.partnerId, opts.personId))
          : inArray(
              shiftSwaps.fromShiftId,
              db
                .select({ id: shifts.id })
                .from(shifts)
                .where(await inDepartment(shifts.departmentId)),
            ),
      ),
    )
    .orderBy(asc(shiftSwaps.createdAt));
  const list = await loadShifts({ ids: rows.flatMap((r) => [r.fromShiftId, r.toShiftId]) });
  const byId = new Map(list.map((s) => [s.id, s]));
  const now = nowLocal();
  const stale: number[] = [];
  const open = rows.flatMap(({ fromShiftId, toShiftId, ...r }) => {
    const from = byId.get(fromShiftId);
    const to = byId.get(toShiftId);
    // A shift that has since changed hands drops the swap from the lists; approving it would fail anyway. So does one
    // whose game has started or passed (Dec 1 list, Jake: old swaps kept showing, pointing at a shift that's gone).
    const live = !!from && !!to && from.personId === r.requester.id && to.personId === r.partner.id && from.startsAt > now && to.startsAt > now;
    if (!live) stale.push(r.id);
    return live ? [{ ...r, from: from!, to: to! }] : [];
  });
  // Ended for good, so they don't come back or wait forever on someone's Dashboard.
  if (stale.length)
    await db
      .update(shiftSwaps)
      .set({ status: "cancelled", decidedAt: now })
      .where(and(inArray(shiftSwaps.id, stale), inArray(shiftSwaps.status, ["asked", "accepted"])));
  return open;
}

/** Ends every open swap that involves one of these shifts (after a trade, or when a shift changes hands). */
export async function cancelSwapsFor(shiftIds: number[], exceptId?: number) {
  if (!shiftIds.length) return [];
  const db = await getDb();
  return db
    .update(shiftSwaps)
    .set({ status: "cancelled" })
    .where(
      and(
        inArray(shiftSwaps.status, ["asked", "accepted"]),
        or(inArray(shiftSwaps.fromShiftId, shiftIds), inArray(shiftSwaps.toShiftId, shiftIds)),
        exceptId ? ne(shiftSwaps.id, exceptId) : undefined,
      ),
    )
    .returning();
}

const swapLine = (s: SwapShift) => `${s.title}, ${s.positionName}, ${formatShortDay(s.startsAt)} ${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}`;

/** The person's open swaps as they read them: what they'd work and give up, and who with. */
export async function swapItemsFor(personId: number) {
  return (await openSwaps({ personId })).map((s) => {
    const mine = s.requester.id === personId;
    const other = mine ? s.partner : s.requester;
    return {
      id: s.id,
      status: s.status as "asked" | "accepted",
      note: s.note,
      mine,
      other: `${other.firstName} ${other.lastName}`,
      give: swapLine(mine ? s.from : s.to),
      get: swapLine(mine ? s.to : s.from),
    };
  });
}
