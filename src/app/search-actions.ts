"use server";

import { and, desc, ilike, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { events } from "@/db/schema";
import { searchSettings } from "@/lib/admin-index";
import { listPeople } from "@/lib/data";
import { inDepartment } from "@/lib/department";
import { HELP } from "@/lib/help";
import { atLeast, can, isAdmin, viewer } from "@/lib/permissions";
import { formatShortDay, nowLocal } from "@/lib/time";

export type SearchHit = { group: "Pages" | "People" | "Games" | "Settings" | "Help"; title: string; detail?: string; href: string };

/** The tabs and pages someone can open, with other words for them. */
function pagesFor(v: NonNullable<Awaited<ReturnType<typeof viewer>>>) {
  const token = v.scheduleToken;
  const pages: { title: string; href: string; words: string; ok: boolean }[] = [
    { title: "Dashboard", href: "/", words: "home", ok: true },
    { title: "My Schedule", href: `/my/${token}`, words: "shifts upcoming calendar", ok: true },
    { title: "My Availability", href: `/my/${token}/availability`, words: "unavailable classes import", ok: true },
    { title: "My Leave", href: `/my/${token}/leave`, words: "time off vacation request", ok: true },
    { title: "Profile", href: "/profile", words: "account photo notifications password face id work history", ok: true },
    { title: "Semester Wrap", href: "/wrap", words: "stats share recap", ok: true },
    { title: "Help", href: "/help", words: "questions how", ok: true },
    { title: "Schedule", href: "/schedule", words: "games crew week", ok: atLeast(v, "scheduler") },
    { title: "Availability", href: "/availability", words: "team heat map", ok: atLeast(v, "scheduler") },
    { title: "Leave", href: "/leave", words: "time off requests", ok: atLeast(v, "scheduler") },
    { title: "Staff", href: "/staff", words: "people crew employees roster", ok: atLeast(v, "scheduler") },
    { title: "Time Clock", href: "/time-clock", words: "punches clocked in", ok: can(v, "timeClock") },
    { title: "Game Day Board", href: "/time-clock/board", words: "live missing late", ok: can(v, "timeClock") },
    { title: "Payroll", href: "/payroll", words: "pay period kronos", ok: can(v, "payroll") },
    { title: "Reports", href: "/reports", words: "attendance hours coverage", ok: can(v, "payroll") },
    { title: "Admin Settings", href: "/admin", words: "settings setup", ok: isAdmin(v) },
  ];
  return pages.filter((p) => p.ok);
}

/**
 * Search Everything (Jake, 2026-11-17): the search box in the header and Ctrl+K. Pages and help for everyone;
 * people and games for schedulers and administrators; settings for administrators.
 */
export async function searchEverything(query: string): Promise<SearchHit[]> {
  const v = await viewer();
  if (!v) return [];
  const q = query.trim().slice(0, 80);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const has = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const hits: SearchHit[] = [];

  for (const p of pagesFor(v)) if (has(`${p.title} ${p.words}`)) hits.push({ group: "Pages", title: p.title, href: p.href });

  if (atLeast(v, "scheduler")) {
    const people = (await listPeople()).filter((p) => !p.removedAt && has(`${p.firstName} ${p.lastName} ${p.email ?? ""}`)).slice(0, 6);
    for (const p of people)
      hits.push({ group: "People", title: `${p.lastName}, ${p.firstName}`, detail: p.active ? undefined : "Inactive", href: `/staff/${p.id}` });
    const db = await getDb();
    const now = nowLocal();
    const games = await db
      .select({ id: events.id, title: events.title, callTime: events.callTime, venue: events.venue })
      .from(events)
      .where(and(await inDepartment(events.departmentId), ...words.map((w) => ilike(events.title, `%${w.replace(/[%_\\]/g, "\\$&")}%`))))
      // Games still to come first, soonest first; then past ones, latest first.
      .orderBy(sql`${events.callTime} < ${now}`, sql`case when ${events.callTime} >= ${now} then ${events.callTime} end asc`, desc(events.callTime))
      .limit(6);
    for (const g of games)
      hits.push({
        group: "Games",
        title: g.title,
        detail: [formatShortDay(g.callTime), g.venue].filter(Boolean).join(" · "),
        href: `/events/${g.id}`,
      });
  }

  if (isAdmin(v)) for (const s of searchSettings(q).slice(0, 5)) hits.push({ group: "Settings", title: s.title, detail: s.where, href: s.href });

  const rank = { employee: 0, scheduler: 1, admin: 2 } as const;
  const mine = rank[v.role === "admin" ? "admin" : v.role === "scheduler" ? "scheduler" : "employee"];
  const help = HELP.filter((t) => rank[t.for] <= mine)
    .flatMap((t) => t.items.map((i) => ({ t, i })))
    .filter(({ t, i }) => has(`${t.title} ${i.q} ${i.a}`))
    .slice(0, 4);
  for (const { t, i } of help) hits.push({ group: "Help", title: i.q, detail: t.title, href: `/help#${t.id}` });
  return hits;
}
