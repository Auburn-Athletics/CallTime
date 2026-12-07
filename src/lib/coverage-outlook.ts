import "server-only";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, people } from "@/db/schema";
import { gameCoverWeek, type GameCover } from "@/app/availability/week-data";
import { listEvents, listPeople } from "@/lib/data";
import { sendEmail } from "@/lib/email";
import { schedulerScope } from "@/lib/permissions";
import { rules } from "@/lib/rules";
import { addDays, formatDay, formatShortDay, formatTime, nowLocal } from "@/lib/time";

/**
 * Coverage Outlook (walkthrough, Dec 7, Jake picked it): on the Week Ahead's day and hour, administrators and full-time
 * staff get every empty spot in the next 14 days, each with how many qualified people are free then (the Free at Game
 * Times numbers from Availability). Full-time staff get only the show types and positions they schedule. It's off until
 * an administrator turns it on in Admin settings › Notifications, since it emails real staff.
 */

export const OUTLOOK_KEY = "coverageOutlookOn";
export const OUTLOOK_DAYS = 14;
const sentKey = (personId: number) => `coverageOutlookSent:${personId}`;

export async function coverageOutlookOn() {
  const db = await getDb();
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, OUTLOOK_KEY));
  return row?.value === "on";
}

export type OutlookGame = GameCover & { showTypeId: number | null };

/** Every game in the 14 days from `from` with at least one empty spot, and each empty position's free count. */
export async function coverageOutlook(from: string): Promise<OutlookGame[]> {
  const [roster, games] = await Promise.all([listPeople(), listEvents(from, addDays(from, OUTLOOK_DAYS))]);
  const typeOf = new Map(games.map((g) => [g.id, g.showTypeId]));
  const weeks = await Promise.all(
    [0, 7].map((start) =>
      gameCoverWeek(
        Array.from({ length: 7 }, (_, i) => addDays(from, start + i)),
        from,
        undefined,
        { roster, weekGames: games },
      ),
    ),
  );
  const seen = new Set<number>();
  return weeks
    .flat()
    .filter((g) => !seen.has(g.id) && seen.add(g.id) && g.day < addDays(from, OUTLOOK_DAYS))
    .map((g) => ({ ...g, showTypeId: typeOf.get(g.id) ?? null, positions: g.positions.filter((p) => p.open > 0) }))
    .filter((g) => g.positions.length > 0);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The email for one person: `scope` limits it to a full-time staff member's show types and positions. */
export function buildOutlookEmail(
  games: OutlookGame[],
  from: string,
  scope?: { showTypeIds: number[]; positionIds: number[] },
  appUrl = process.env.APP_URL,
) {
  const mine = scope
    ? games
        .map((g) => ({
          ...g,
          positions: g.positions.filter(
            (p) => (g.showTypeId != null && scope.showTypeIds.includes(g.showTypeId)) || scope.positionIds.includes(p.positionId),
          ),
        }))
        .filter((g) => g.positions.length)
    : games;
  const spots = mine.reduce((n, g) => n + g.positions.reduce((m, p) => m + p.open, 0), 0);
  const thin = mine.reduce((n, g) => n + g.positions.filter((p) => p.free < p.open).length, 0);
  const period = `${formatShortDay(`${from} 00:00:00`)} – ${formatShortDay(`${addDays(from, OUTLOOK_DAYS - 1)} 00:00:00`)}`;
  const summary = `${spots} empty ${spots === 1 ? "spot" : "spots"} in ${mine.length} ${mine.length === 1 ? "event" : "events"}${thin ? `, ${thin} with fewer people free than spots` : ""}`;
  const free = (p: { open: number; free: number }) => `${p.free} free${p.free < p.open ? " (short)" : ""}`;
  const link = appUrl ? `${appUrl.replace(/\/$/, "")}/coverage` : null;
  const text = [
    `Coverage Outlook: ${period}`,
    summary,
    "",
    ...mine.flatMap((g) => [
      `${g.title}, ${formatDay(g.callTime)} ${formatTime(g.callTime)}`,
      ...g.positions.map((p) => `- ${p.name}: ${p.open} empty, ${free(p)}`),
    ]),
    ...(mine.length ? [] : ["Every spot is filled."]),
    ...(link ? ["", `Open Coverage: ${link}`] : []),
  ].join("\n");
  const cell = "padding:6px 10px;border-bottom:1px solid #e2e8f0;vertical-align:top;text-align:left";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#1e293b;max-width:720px">
<h1 style="font-size:22px;margin:0 0 4px">Coverage Outlook</h1>
<p style="margin:0 0 4px;color:#475569">${esc(period)}</p>
<p style="margin:0 0 16px;color:#475569">${esc(summary)}</p>
${
  mine.length
    ? `<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;width:100%"><thead><tr>${["Event", "Position", "Empty", "Free"]
        .map((h) => `<th style="${cell};color:#475569;font-size:12px;font-weight:600">${h}</th>`)
        .join("")}</tr></thead><tbody>${mine
        .flatMap((g) =>
          g.positions.map(
            (p, i) =>
              `<tr><td style="${cell}">${i ? "" : `${esc(g.title)}<br><span style="color:#475569">${esc(`${formatDay(g.callTime)}, ${formatTime(g.callTime)}`)}</span>`}</td><td style="${cell}">${esc(p.name)}</td><td style="${cell}">${p.open}</td><td style="${cell}${p.free < p.open ? ";color:#9a3412;font-weight:600" : ""}">${esc(free(p))}</td></tr>`,
          ),
        )
        .join("")}</tbody></table>`
    : `<p style="margin:0;color:#475569">Every spot is filled.</p>`
}
${link ? `<p style="margin:24px 0 0"><a href="${esc(link)}" style="background:#13294b;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;display:inline-block">Open Coverage</a></p>` : ""}
<p style="margin:24px 0 0;color:#64748b;font-size:12px">"Free" counts qualified people who aren't off, unavailable or working something else then. An administrator turns this email on or off in Admin settings › Notifications.</p>
</div>`;
  return { subject: "Coverage Outlook", text, html, spots };
}

/** Sends it on the Week Ahead's day and hour, once a week each, when it's on (cron every 5 minutes). */
export async function sendCoverageOutlook(now = nowLocal()) {
  const day = now.slice(0, 10);
  const { weekAheadDay, weekAheadHour } = rules();
  if (new Date(`${day}T00:00:00Z`).getUTCDay() !== weekAheadDay || Number(now.slice(11, 13)) < weekAheadHour) return 0;
  if (!(await coverageOutlookOn())) return 0;
  const db = await getDb();
  const crew = await db
    .select({ id: people.id, email: people.email, role: people.role })
    .from(people)
    .where(
      and(or(eq(people.role, "admin"), eq(people.role, "scheduler")), eq(people.active, true), eq(people.approved, true), isNull(people.removedAt)),
    );
  if (!crew.length) return 0;
  const lastSent = new Map(
    (
      await db
        .select()
        .from(appSettings)
        .where(
          inArray(
            appSettings.key,
            crew.map((c) => sentKey(c.id)),
          ),
        )
    ).map((r) => [r.key, r.value]),
  );
  const due = crew.filter((c) => c.email && (lastSent.get(sentKey(c.id)) ?? "") < day);
  if (!due.length) return 0;
  const games = await coverageOutlook(day);
  let sent = 0;
  for (const c of due) {
    const scope = c.role === "admin" ? undefined : await schedulerScope(c.id);
    const email = buildOutlookEmail(games, day, scope);
    // Full-time staff with nothing empty in their areas don't get an empty email.
    if (scope && !email.spots) continue;
    const [claimed] = await db
      .insert(appSettings)
      .values({ key: sentKey(c.id), value: day })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: day }, setWhere: sql`${appSettings.value} < ${day}` })
      .returning();
    if (!claimed) continue;
    if (await sendEmail(c.email, email.subject, email.text, { html: email.html })) sent++;
  }
  return sent;
}
