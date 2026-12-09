import "server-only";
import { rules } from "@/lib/rules";
import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, feedback } from "@/db/schema";
import { CHANGES, type ChangeAudience } from "@/lib/changelog";
import { isDemo } from "@/lib/demo-mode";
import { sendEmail } from "@/lib/email";
import { inbox } from "@/lib/inbox";
import { addDays, formatShortDay, formatTime, nowLocal } from "@/lib/time";

/**
 * "What Changed This Week" (Jake, 2026-10-21): every Wednesday at 8 AM department time, an email to
 * Jake with the week's changes to CallTime (src/lib/changelog.ts), for every permission first and
 * then each permission, plus the feature requests and feedback sent that week. CHANGES_EMAIL sends
 * it somewhere else.
 */
// Sent to CHANGES_EMAIL, else FEEDBACK_EMAIL, else ADMIN_EMAIL (src/lib/inbox.ts).
// Wednesday at 8 AM unless Admin settings › Notifications › Email says otherwise.
/** When the last one went out (claimed before sending), and the last change day it covered. */
const SENT_KEY = "changesEmailSent";
const THROUGH_KEY = "changesEmailThrough";

const GROUPS: { for: ChangeAudience; title: string }[] = [
  { for: "all", title: "All Permissions" },
  { for: "admin", title: "Administrators" },
  { for: "scheduler", title: "Full-Time Staff" },
  { for: "employee", title: "Employees" },
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const short = (day: string) => formatShortDay(`${day} 00:00:00`);

type Section = { title: string; empty: string; items: string[] };

/** The email for changes dated `from` through `through`, and feedback sent after `since` up to `now`. */
export async function buildChangesEmail(from: string, through: string, since: string, now: string) {
  const db = await getDb();
  const sent = await db
    .select()
    .from(feedback)
    .where(and(gt(feedback.sentAt, since), lte(feedback.sentAt, now)))
    .orderBy(asc(feedback.sentAt));
  const changes = CHANGES.filter((c) => c.date >= from && c.date <= through).sort((a, b) => a.date.localeCompare(b.date));
  const note = (f: (typeof sent)[number]) => `${f.name} (${short(f.sentAt.slice(0, 10))}, ${formatTime(f.sentAt)}): ${f.message}`;

  const sections: Section[] = [
    ...GROUPS.map((g) => ({
      title: g.title,
      empty: g.for === "all" ? "No changes for everyone this week." : `No changes just for ${g.title.toLowerCase()} this week.`,
      items: changes.filter((c) => c.for === g.for).map((c) => `${short(c.date)}: ${c.text}`),
    })),
    { title: "Feature Requests", empty: "No feature requests this week.", items: sent.filter((f) => f.kind === "feature").map(note) },
    { title: "Feedback", empty: "No feedback this week.", items: sent.filter((f) => f.kind !== "feature").map(note) },
  ];

  const period = from === through ? short(from) : `${short(from)} – ${short(through)}`;
  const summary = `${changes.length} change${changes.length === 1 ? "" : "s"}, ${sent.length} feature request${sent.length === 1 ? "" : "s"} and feedback message${sent.length === 1 ? "" : "s"}.`;
  const text = [
    "What Changed This Week in CallTime",
    period,
    summary,
    ...sections.flatMap((s) => ["", `${s.title} (${s.items.length})`, ...(s.items.length ? s.items.map((i) => `- ${i}`) : [s.empty])]),
  ].join("\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#1e293b;max-width:720px">
<h1 style="font-size:22px;margin:0 0 4px">What Changed This Week</h1>
<p style="margin:0 0 4px;color:#475569">${esc(period)}</p>
<p style="margin:0 0 16px;color:#475569">${esc(summary)}</p>
${sections
  .map(
    (
      s,
    ) => `<h2 style="font-size:16px;margin:22px 0 6px">${esc(s.title)} <span style="color:#64748b;font-weight:normal">(${s.items.length})</span></h2>
${
  s.items.length
    ? `<ul style="margin:0;padding-left:20px">${s.items.map((i) => `<li style="margin:0 0 6px;white-space:pre-wrap">${esc(i)}</li>`).join("")}</ul>`
    : `<p style="margin:0;color:#64748b">${esc(s.empty)}</p>`
}`,
  )
  .join("\n")}
</div>`;
  return { subject: `What Changed This Week in CallTime (${period})`, text, html };
}

/**
 * Sends it once each Wednesday from 8 AM, with the shift reminders (cron every 5 minutes). It covers
 * the change days after the last email through yesterday (the first one also takes in today), and
 * the feedback sent since the last email. Claiming the "sent" row first means two runs can't both send.
 */
export async function sendChangesEmail(now = nowLocal()) {
  if (isDemo()) return 0;
  const day = now.slice(0, 10);
  if (new Date(`${day}T00:00:00Z`).getUTCDay() !== rules().changesDay || Number(now.slice(11, 13)) < rules().changesHour) return 0;
  const db = await getDb();
  const saved = await db
    .select()
    .from(appSettings)
    .where(sql`${appSettings.key} in (${SENT_KEY}, ${THROUGH_KEY})`);
  const lastSent = saved.find((r) => r.key === SENT_KEY)?.value ?? null;
  const lastThrough = saved.find((r) => r.key === THROUGH_KEY)?.value ?? null;
  if (lastSent && lastSent >= day) return 0;
  const to = inbox("CHANGES_EMAIL", "FEEDBACK_EMAIL");
  if (!to) return 0;
  const [claimed] = await db
    .insert(appSettings)
    .values({ key: SENT_KEY, value: now })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: now }, setWhere: sql`${appSettings.value} < ${day}` })
    .returning();
  if (!claimed) return 0;
  const through = lastThrough ? addDays(day, -1) : day;
  const from = lastThrough ? addDays(lastThrough, 1) : addDays(day, -6);
  const since = lastSent ?? `${addDays(day, -7)} ${now.slice(11)}`;
  const email = await buildChangesEmail(from, through, since, now);
  const sent = await sendEmail(to, email.subject, email.text, { html: email.html });
  if (!sent) {
    // Let the next run try again.
    await db.delete(appSettings).where(eq(appSettings.key, SENT_KEY));
    if (lastSent) await db.insert(appSettings).values({ key: SENT_KEY, value: lastSent });
    return 0;
  }
  await db
    .insert(appSettings)
    .values({ key: THROUGH_KEY, value: through })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: through } });
  return 1;
}
