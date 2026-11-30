import "server-only";
import { isTrainingType } from "@/lib/positions";
import { rules } from "@/lib/rules";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, people } from "@/db/schema";
import { listEvents, listLeave, listPeople, listShowTypes, releasedShifts, weekHours } from "@/lib/data";
import { sendEmail } from "@/lib/email";
import { certStatus } from "@/lib/cert-rules";
import { certsNeedingRenewal, listCertifications } from "@/lib/certifications";
import { features } from "@/lib/features";
import { personLimit, weeklyLimits } from "@/lib/settings";
import { addDays, formatDay, formatShortDay, formatTime, nowLocal, today, weekStart } from "@/lib/time";

/**
 * "The Week Ahead" (Jake, 2026-10-21): a Monday morning email to administrators with who's close
 * to their weekly hour limit, released shifts nobody has picked up, who's on leave, the trainings,
 * and the schedule of events. Each administrator picks Off, Weekly, Every 2 Weeks or Monthly in
 * Admin settings › Notifications; it covers the days until their next one.
 */

export const WEEK_AHEAD_CHOICES = [
  { id: "off", label: "Off" },
  { id: "weekly", label: "Weekly" },
  { id: "biweekly", label: "Every 2 Weeks" },
  { id: "monthly", label: "Monthly" },
] as const;
export type WeekAheadChoice = (typeof WEEK_AHEAD_CHOICES)[number]["id"];
export const DEFAULT_WEEK_AHEAD: WeekAheadChoice = "weekly";
/** Hours under the weekly limit that count as "close". */
const CLOSE_HOURS = 3;

const choiceKey = (personId: number) => `weekAhead:${personId}`;
const sentKey = (personId: number) => `weekAheadSent:${personId}`;

export async function weekAheadChoice(personId: number): Promise<WeekAheadChoice> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, choiceKey(personId)));
  return WEEK_AHEAD_CHOICES.some((c) => c.id === row?.value) ? (row!.value as WeekAheadChoice) : DEFAULT_WEEK_AHEAD;
}

export async function setWeekAheadChoice(personId: number, choice: WeekAheadChoice) {
  const db = await getDb();
  await db
    .insert(appSettings)
    .values({ key: choiceKey(personId), value: choice })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: choice } });
}

/** How many days one email covers: until the next one. */
export const daysCovered = (choice: WeekAheadChoice, monday: string) => {
  if (choice === "biweekly") return 14;
  if (choice !== "monthly") return 7;
  // Monthly goes out the first Monday of each month and runs to the first Monday of the next.
  let next = addDays(monday, 28);
  while (Number(next.slice(8, 10)) > 7) next = addDays(next, 7);
  return Math.round((Date.parse(`${next}T00:00:00Z`) - Date.parse(`${monday}T00:00:00Z`)) / 86_400_000);
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const range = (from: string, days: number) => `${formatShortDay(`${from} 00:00:00`)} – ${formatShortDay(`${addDays(from, days - 1)} 00:00:00`)}`;
const time = (start: string, end: string) => `${formatTime(start)} – ${formatTime(end)}`;

type Section = { title: string; empty: string; rows: string[][]; head?: string[] };

/** The email's contents for the days starting at `from`. */
export async function buildWeekAhead(from: string, days: number, appUrl = process.env.APP_URL) {
  const to = addDays(from, days);
  const now = nowLocal();
  const [staff, limits, types, events, leave, released, certTypes, renew] = await Promise.all([
    listPeople(),
    weeklyLimits(),
    listShowTypes(),
    listEvents(from, to),
    listLeave({ status: "approved" }),
    releasedShifts(now),
    listCertifications(),
    certsNeedingRenewal(from, to),
  ]);
  const active = staff.filter((p) => p.active && p.approved && !p.removedAt);
  const typeName = new Map(types.map((t) => [t.id, t.name]));

  // Close to the limit in the Sunday-to-Saturday week the email starts in.
  const hours = await weekHours(
    active.map((p) => p.id),
    from,
  );
  const close = features().hourLimits
    ? active
        .map((p) => ({ p, limit: personLimit(p, limits, from), hours: hours.get(p.id) ?? 0 }))
        .filter((x) => x.limit != null && x.hours > 0 && x.hours >= x.limit - CLOSE_HOURS)
        .sort((a, b) => b.hours / b.limit! - a.hours / a.limit! || a.p.lastName.localeCompare(b.p.lastName))
    : [];
  const week = weekStart(from);
  const hoursTitle = `Close to Their Hour Limit (week of ${formatShortDay(`${week} 00:00:00`)})`;

  const outstanding = released.filter((r) => r.startsAt < `${to} 00:00:00`);
  const onLeave = leave
    .filter((l) => l.startDay < to && l.endDay >= from)
    .sort((a, b) => a.startDay.localeCompare(b.startDay) || a.lastName.localeCompare(b.lastName));
  const leaveDays = (l: (typeof onLeave)[number]) =>
    l.startDay === l.endDay
      ? formatShortDay(`${l.startDay} 00:00:00`)
      : `${formatShortDay(`${l.startDay} 00:00:00`)} – ${formatShortDay(`${l.endDay} 00:00:00`)}`;

  const typeOf = new Map(types.map((t) => [t.id, t]));
  const trainings = events.filter((e) => isTrainingType(typeOf.get(e.showTypeId ?? -1)));
  const games = events.filter((e) => !isTrainingType(typeOf.get(e.showTypeId ?? -1)));
  const crew = (e: (typeof events)[number]) => {
    const spots = e.shifts.filter((s) => s.status !== "declined");
    const filled = spots.filter((s) => s.personId).length;
    return `${filled} of ${spots.length} filled`;
  };

  const sections: Section[] = [
    ...(features().hourLimits
      ? [
          {
            title: hoursTitle,
            empty: "No one is within 3 hours of their limit.",
            head: ["Name", "Scheduled", "Limit"],
            rows: close.map((x) => [x.p.name, `${+x.hours.toFixed(2)} hrs`, `${x.limit} hrs${x.hours > x.limit! ? " (over)" : ""}`]),
          },
        ]
      : []),
    {
      title: "Released Shifts Still Open",
      empty: "Every released shift has been picked up.",
      head: ["Shift", "When", "Released by"],
      rows: outstanding.map((r) => [`${r.title}, ${r.positionName}`, `${formatDay(r.startsAt)}, ${time(r.startsAt, r.endsAt)}`, r.releasedByName]),
    },
    {
      title: "On Leave",
      empty: "No one is on leave.",
      head: ["Name", "Days", "Note"],
      rows: onLeave.map((l) => [`${l.firstName} ${l.lastName}`, leaveDays(l), l.notes ?? ""]),
    },
    // Only once the department tracks certifications (Staff › Certifications).
    ...(certTypes.length
      ? [
          {
            title: "Certifications to Renew",
            empty: "No certifications expire before the next email.",
            head: ["Name", "Certification", "Expires"],
            rows: renew.map((r) => [
              r.personName,
              r.positions.length ? `${r.certName} (for ${r.positions.join(", ")})` : r.certName,
              `${certStatus(r.expiresOn, from) === "expired" ? "Expired " : ""}${formatShortDay(`${r.expiresOn} 00:00:00`)}`,
            ]),
          },
        ]
      : []),
    {
      title: "Trainings",
      empty: "No trainings scheduled.",
      head: ["Training", "When", "Crew"],
      rows: trainings.map((e) => [
        [e.title, ...new Set(e.shifts.map((s) => s.positionName))].join(" · "),
        `${formatDay(e.callTime)}, ${time(e.callTime, e.endsAt)}`,
        [...new Set(e.shifts.flatMap((s) => (s.personName ? [s.personName] : [])))].join(", ") || "No one yet",
      ]),
    },
    {
      title: "Schedule of Events",
      empty: "No events scheduled.",
      head: ["Event", "When", "Crew"],
      rows: games.map((e) => [
        [e.title, typeName.get(e.showTypeId ?? -1), e.venue].filter(Boolean).join(" · "),
        `${formatDay(e.callTime)}, ${time(e.callTime, e.endsAt)}`,
        crew(e),
      ]),
    },
  ];

  const period = range(from, days);
  const summary = [
    `${games.length} ${games.length === 1 ? "event" : "events"}`,
    `${trainings.length} ${trainings.length === 1 ? "training" : "trainings"}`,
    `${outstanding.length} released ${outstanding.length === 1 ? "shift" : "shifts"} open`,
    `${onLeave.length} on leave`,
  ].join(" · ");
  const link = appUrl ? `${appUrl.replace(/\/$/, "")}/schedule?date=${from}` : null;

  const text = [
    `The Week Ahead: ${period}`,
    summary,
    ...sections.flatMap((s) => ["", s.title.toUpperCase(), ...(s.rows.length ? s.rows.map((r) => `- ${r.filter(Boolean).join(" | ")}`) : [s.empty])]),
    ...(link ? ["", `Open the schedule: ${link}`] : []),
  ].join("\n");

  const cell = "padding:6px 10px;border-bottom:1px solid #e2e8f0;vertical-align:top;text-align:left";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#1e293b;max-width:720px">
<h1 style="font-size:22px;margin:0 0 4px">The Week Ahead</h1>
<p style="margin:0 0 4px;color:#475569">${esc(period)}</p>
<p style="margin:0 0 16px;color:#475569">${esc(summary)}</p>
${sections
  .map(
    (s) => `<h2 style="font-size:16px;margin:22px 0 6px">${esc(s.title)} <span style="color:#64748b;font-weight:normal">(${s.rows.length})</span></h2>
${
  s.rows.length
    ? `<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;width:100%"><thead><tr>${s.head!.map((h) => `<th style="${cell};color:#64748b;font-size:12px;font-weight:600">${esc(h)}</th>`).join("")}</tr></thead><tbody>${s.rows
        .map((r) => `<tr>${r.map((c, i) => `<td style="${cell}${i ? ";white-space:nowrap" : ""}">${esc(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`
    : `<p style="margin:0;color:#64748b">${esc(s.empty)}</p>`
}`,
  )
  .join("\n")}
${link ? `<p style="margin:24px 0 0"><a href="${esc(link)}" style="background:#13294b;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;display:inline-block">Open the Schedule</a></p>` : ""}
<p style="margin:24px 0 0;color:#94a3b8;font-size:12px">Change how often you get this in Admin settings › Notifications › The Week Ahead.</p>
</div>`;
  return {
    subject: "The Week Ahead",
    text,
    html,
    counts: {
      events: games.length,
      trainings: trainings.length,
      released: outstanding.length,
      leave: onLeave.length,
      close: close.length,
      certs: renew.length,
    },
  };
}

/** Whether this administrator's copy is due on `monday` (the send day, Monday unless picked), given when they last got one. */
export function isDue(choice: WeekAheadChoice, monday: string, lastSent: string | null) {
  if (choice === "off") return false;
  if (lastSent && lastSent >= monday) return false;
  if (choice === "weekly") return true;
  if (choice === "biweekly") return !lastSent || lastSent <= addDays(monday, -14);
  return Number(monday.slice(8, 10)) <= 7; // monthly: the first send day of the month
}

/**
 * Sends each administrator their copy when it's due: Mondays from 7 AM unless the department picks
 * another day and hour (Admin settings › Notifications, Jake 2026-10-21), with the shift reminders
 * (cron every 5 minutes). Claiming the "sent" row first means two runs at once can't both send it.
 */
export async function sendWeekAhead(now = nowLocal()) {
  const day = now.slice(0, 10);
  const { weekAheadDay, weekAheadHour } = rules();
  if (new Date(`${day}T00:00:00Z`).getUTCDay() !== weekAheadDay || Number(now.slice(11, 13)) < weekAheadHour) return 0;
  const db = await getDb();
  const admins = await db
    .select({ id: people.id, email: people.email })
    .from(people)
    .where(and(eq(people.role, "admin"), eq(people.active, true), eq(people.approved, true), isNull(people.removedAt)));
  if (!admins.length) return 0;
  const saved = await db
    .select()
    .from(appSettings)
    .where(
      inArray(
        appSettings.key,
        admins.flatMap((a) => [choiceKey(a.id), sentKey(a.id)]),
      ),
    );
  const value = (key: string) => saved.find((r) => r.key === key)?.value ?? null;
  const built = new Map<number, Awaited<ReturnType<typeof buildWeekAhead>>>();
  let sent = 0;
  for (const a of admins) {
    const raw = value(choiceKey(a.id));
    const choice = (WEEK_AHEAD_CHOICES.some((c) => c.id === raw) ? raw : DEFAULT_WEEK_AHEAD) as WeekAheadChoice;
    if (!a.email || !isDue(choice, day, value(sentKey(a.id)))) continue;
    const [claimed] = await db
      .insert(appSettings)
      .values({ key: sentKey(a.id), value: day })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: day }, setWhere: sql`${appSettings.value} < ${day}` })
      .returning();
    if (!claimed) continue;
    const days = daysCovered(choice, day);
    if (!built.has(days)) built.set(days, await buildWeekAhead(day, days));
    const email = built.get(days)!;
    if (await sendEmail(a.email, email.subject, email.text, { html: email.html })) sent++;
  }
  return sent;
}

/** Admin settings › Notifications › Send Me a Preview: this week's email, now. */
export async function sendWeekAheadPreview(personId: number, email: string | null) {
  const choice = await weekAheadChoice(personId);
  const monday = (() => {
    const t = today();
    const d = new Date(`${t}T00:00:00Z`).getUTCDay();
    return addDays(t, (rules().weekAheadDay - d + 7) % 7);
  })();
  const built = await buildWeekAhead(monday, daysCovered(choice === "off" ? "weekly" : choice, monday));
  return { sent: await sendEmail(email, `${built.subject} (preview)`, built.text, { html: built.html }), built };
}
