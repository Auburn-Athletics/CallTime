import "server-only";
import { and, gte, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { unavailability } from "@/db/schema";
import { blocks } from "@/lib/availability";
import { listEvents, listPeople, listShowTypes, payRateLookup, slotsBetween } from "@/lib/data";
import { listCertifications } from "@/lib/certifications";
import { paysNothing } from "@/lib/pay";
import { certCurrent, worksAt } from "@/lib/people";
import { personLimit, weeklyLimits } from "@/lib/settings";
import { addDays, formatHours, formatShortDay, formatTime, hoursBetween, nowLocal, weekStart } from "@/lib/time";
import type { CheckIssue } from "@/lib/check-kinds";

/**
 * Check Schedule (Jake, 2026-10-20): what to fix before publishing the games
 * in [from, to): unfilled spots, double-booked people, people on a shift when
 * they're unavailable, over their weekly hours, not approved for the position,
 * without a current certification it needs, or with no pay rate for it. `showTypeIds` narrows it to the show types a scheduler runs.
 */
export async function checkSchedule(from: string, to: string, showTypeIds?: Set<number>) {
  // Whole weeks, so hours from games just outside the dates still count toward the weekly limit.
  const weekFrom = weekStart(from);
  const weekTo = addDays(weekStart(addDays(to, -1)), 7);
  const [allEvents, staff, limits, types, rateOf, slots, offDays, certs] = await Promise.all([
    listEvents(weekFrom, weekTo),
    listPeople({ includeInactive: true }),
    weeklyLimits(),
    listShowTypes(),
    payRateLookup(),
    slotsBetween(from, addDays(to, 1)),
    getDb().then((db) =>
      db
        .select()
        .from(unavailability)
        .where(and(gte(unavailability.day, from), lte(unavailability.day, to))),
    ),
    listCertifications(),
  ]);
  const certNames = (positionId: number) =>
    certs
      .filter((c) => c.positionIds.includes(positionId))
      .map((c) => c.name)
      .join(", ");
  const person = new Map(staff.map((p) => [p.id, p]));
  const typeName = new Map(types.map((t) => [t.id, t.name]));
  const inRange = (at: string) => at >= `${from} 00:00:00` && at < `${to} 00:00:00`;
  const issues: CheckIssue[] = [];

  // Games that have already started are left out: nothing to fix there anymore (Nov 27 list, Jake).
  const now = nowLocal();
  const events = allEvents.filter(
    (e) => inRange(e.callTime) && e.callTime > now && (!showTypeIds || (e.showTypeId != null && showTypeIds.has(e.showTypeId))),
  );
  const crewed = events.flatMap((e) =>
    e.shifts.filter((s) => s.personId != null && s.status !== "declined").map((s) => ({ ...s, event: e, who: person.get(s.personId!)! })),
  );

  for (const e of events) {
    const open = new Map<string, number>();
    for (const s of e.shifts) if (s.personId == null) open.set(s.positionName, (open.get(s.positionName) ?? 0) + 1);
    for (const [position, n] of open)
      issues.push({ kind: "open", eventId: e.id, when: e.callTime, text: `${e.title}: ${position}, ${n} ${n === 1 ? "spot" : "spots"} open` });
  }

  for (const s of crewed) {
    const name = s.who?.name ?? s.personName ?? "Someone";
    const where = `${s.event.title}, ${s.positionName}`;
    if (s.who && !worksAt(s.who, s.positionId, s.event.showTypeId))
      issues.push({ kind: "qualified", eventId: s.eventId, when: s.startsAt, text: `${name}: ${where}` });
    else if (s.who && !certCurrent(s.who, s.positionId, s.startsAt))
      issues.push({ kind: "cert", eventId: s.eventId, when: s.startsAt, text: `${name}: ${where} (${certNames(s.positionId)})` });
    if (s.who && !paysNothing(s.who) && !rateOf(s.personId, s.positionId, typeName.get(s.event.showTypeId ?? -1), s.eventId))
      issues.push({ kind: "rate", eventId: s.eventId, when: s.startsAt, text: `${name}: ${where}` });
    const days = new Set([s.startsAt.slice(0, 10), s.endsAt.slice(0, 10)]);
    const leave = offDays.find((u) => u.personId === s.personId && days.has(u.day));
    const slot = slots.find((sl) => sl.personId === s.personId && blocks(sl, s.startsAt, s.endsAt));
    if (leave || slot)
      issues.push({
        kind: "unavailable",
        eventId: s.eventId,
        when: s.startsAt,
        text: `${name}: ${where} (${leave ? (leave.leaveRequestId ? "on leave" : "day off") : "unavailable then"})`,
      });
  }

  // Two shifts for one person that overlap, each pair once.
  const byPerson = new Map<number, typeof crewed>();
  for (const s of crewed) byPerson.set(s.personId!, [...(byPerson.get(s.personId!) ?? []), s]);
  for (const list of byPerson.values()) {
    const sorted = [...list].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    for (let i = 0; i < sorted.length; i++)
      for (let j = i + 1; j < sorted.length && sorted[j].startsAt < sorted[i].endsAt; j++) {
        const [a, b] = [sorted[i], sorted[j]];
        issues.push({
          kind: "double",
          eventId: b.eventId,
          when: a.startsAt,
          text: `${a.who?.name ?? a.personName}: ${a.event.title} (${a.positionName}, ${formatTime(a.startsAt)}) and ${b.event.title} (${b.positionName}, ${formatTime(b.startsAt)})`,
        });
      }
  }

  // Weekly hours count every game that week, not just the show types being checked.
  const weekly = new Map<string, number>();
  for (const e of allEvents)
    for (const s of e.shifts)
      if (s.personId != null && (s.status === "confirmed" || s.status === "offered")) {
        const key = `${s.personId}:${weekStart(s.startsAt.slice(0, 10))}`;
        weekly.set(key, (weekly.get(key) ?? 0) + hoursBetween(s.startsAt, s.endsAt));
      }
  const checked = new Set(crewed.map((s) => s.personId));
  for (const [key, hours] of weekly) {
    const [id, week] = key.split(":");
    const who = person.get(Number(id));
    const limit = who && personLimit(who, limits, week);
    if (!who || limit == null || hours <= limit + 1e-9 || !checked.has(who.id) || addDays(week, 7) <= from || week >= to) continue;
    issues.push({
      kind: "hours",
      when: `${week} 00:00:00`,
      text: `${who.name}: ${formatHours(hours)} hours the week of ${formatShortDay(`${week} 00:00:00`)}, limit ${limit}`,
    });
  }

  issues.sort((a, b) => a.when.localeCompare(b.when));
  const unpublished = events.reduce((n, e) => n + e.shifts.filter((s) => !s.publishedAt).length, 0);
  return { issues, games: events.length, unpublished };
}
