"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { notifyEvent, people } from "@/db/schema";
import { audit } from "@/lib/audit";
import { requireRole, requirePower } from "@/lib/permissions";
import { forgetTimePrefs } from "@/db";
import { espnSchoolName } from "@/lib/matchup";
import { FEATURE_KEYS, type Features } from "@/lib/features";
import { geocode, parseCoords, type Place } from "@/lib/geo";
import { DATE_FORMATS, isZone, TIME_FORMATS } from "@/lib/regions";
import { formatDay, formatTime, today, WEEKDAY_LONG } from "@/lib/time";
import {
  DEFAULT_MATCHUP_SCHOOL,
  DEFAULT_WEATHER_PLACE,
  AUTO_CLOCK_OUT_MILES,
  autoClockOut,
  BACKUP_CLOCK_OUT_MINUTES,
  availabilityDueDates,
  schedulerAlertIds,
  setSchedulerAlertIds,
  setSchedulerPublish,
  setSettings,
  setWeeklyLimits,
  setLimitOffRanges,
  type LimitOffRange,
  type WeeklyLimits,
  dashboardDepartment,
  saveDashboardOff,
  saveDashboardStart,
  saveTabNames,
  GAME_DAY_CONTACT_KEY,
  setAdminTwoStepRule,
} from "@/lib/settings";
import { LOG_KEEP_CHOICES } from "@/lib/settings-choices";
import { WIDGETS, type WidgetId } from "@/lib/dashboard-prefs";
import { MAX_TAB_NAME, TABS } from "@/lib/tab-names";
import { checkSlack, removeSlackConnection, saveSlackConnection, savedSlackToken } from "@/lib/slack";
import { notifyTemplates, saveNotifyTemplates } from "@/lib/notify";
import { EVENTS } from "@/lib/notify-options";
import { emailHtml, emailText, fillTemplate, pushText, sampleData, STARTER_TEMPLATES } from "@/lib/notify-templates";
import { sendEmail } from "@/lib/email";
import { sendPush } from "@/lib/push";
import { CALL_RULES_KEY, listPositions, listShowTypes } from "@/lib/data";
import { cleanRules, MAX_CALL_MINUTES } from "@/lib/call-rules";
import { sendWeekAheadPreview, setWeekAheadChoice, WEEK_AHEAD_CHOICES, type WeekAheadChoice } from "@/lib/week-ahead";
import { OUTLOOK_KEY } from "@/lib/coverage-outlook";
import { isDemo } from "@/lib/demo-mode";
import {
  CLOCK_IN_EARLY_CHOICES,
  duration,
  FIRST_REMINDER_CHOICES,
  LATE_CHOICES,
  PERIOD_LENGTHS,
  RULE_KEYS,
  SECOND_REMINDER_CHOICES,
  parseRules,
  rules,
  type Rules,
} from "@/lib/rules";

type Result = { error?: string; ok?: string } | null;

/**
 * The department Slack channels on the Dashboard: a bot token and one or more
 * channel IDs (or channel links), each checked with Slack before saving. A blank
 * token keeps the saved one.
 */
export async function saveSlack(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  if (form.get("remove") === "1") {
    await removeSlackConnection();
    // Who connected or disconnected Slack is recorded; the token never is (security review, 2026-11-18).
    await audit("settings.slack", "Disconnected Slack.");
    revalidatePath("/", "layout");
    return { ok: "Slack is disconnected." };
  }
  const token = String(form.get("token") ?? "").trim() || (await savedSlackToken());
  if (!token?.startsWith("xox")) return { error: "Paste the Bot User OAuth Token. It starts with xoxb-." };
  const ids = [
    ...new Set(
      String(form.get("channels") ?? "")
        .split(/[\s,]+/)
        .map((c) => c.replace(/^.*\/archives\/([A-Z0-9]+).*$/i, "$1").toUpperCase())
        .filter(Boolean),
    ),
  ];
  if (!ids.length) return { error: "Add at least one channel ID." };
  const bad = ids.find((c) => !/^[CG][A-Z0-9]{6,}$/.test(c));
  if (bad) return { error: `"${bad}" isn't a channel ID. Channel IDs start with C and are at the bottom of the channel's details.` };
  const channels: { id: string; name: string }[] = [];
  for (const id of ids) {
    const check = await checkSlack(token, id);
    if (check.error) return { error: ids.length > 1 ? `${id}: ${check.error}` : check.error };
    channels.push({ id, name: check.name ?? id });
  }
  await saveSlackConnection(token, channels); // the token is encrypted (src/lib/secret-box.ts)
  await audit("settings.slack", `Connected Slack to ${channels.map((c) => `#${c.name}`).join(", ")}.`);
  revalidatePath("/", "layout");
  return { ok: `Connected to ${channels.map((c) => `#${c.name}`).join(", ")}. Their newest messages are on the Dashboard.` };
}

/** Admin settings › Integration › Weather: turns Game Day Weather on or off for every Dashboard. */
export async function saveWeather(form: FormData) {
  await requireRole("admin");
  const on = form.get("on") === "1";
  await setSettings({ weather: on ? null : "off" });
  await audit("settings.weather", `Turned Game Day Weather ${on ? "on" : "off"}.`);
  revalidatePath("/", "layout");
}

/** Admin settings › Integration › Weather: the city the forecast is for. Empty goes back to the default. */
export async function saveWeatherPlace(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  if (form.get("reset") === "1") {
    await setSettings({ weatherPlace: null });
    await audit("settings.weather", `Set Game Day Weather back to ${DEFAULT_WEATHER_PLACE.name}.`);
    revalidatePath("/", "layout");
    return { ok: `Weather is for ${DEFAULT_WEATHER_PLACE.name} again.` };
  }
  const name = String(form.get("name") ?? "")
    .trim()
    .slice(0, 120);
  const lat = Number(form.get("lat"));
  const lng = Number(form.get("lng"));
  if (!name || !form.get("lat") || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
    return { error: "Start typing a city, then pick it from the list." };
  await setSettings({ weatherPlace: JSON.stringify({ name, lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)) }) });
  await audit("settings.weather", `Set Game Day Weather to ${name}.`);
  revalidatePath("/", "layout");
  return { ok: `Saved. Weather is now for ${name}.` };
}

/** Admin settings › Clock-In Window: how many minutes before a shift crew can clock in, or any time that day. */
export async function saveClockInEarly(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const raw = String(form.get("minutes") ?? "");
  const minutes = Number(raw);
  if (raw !== "any" && !(CLOCK_IN_EARLY_CHOICES as readonly number[]).includes(minutes)) return { error: "Pick a choice from the list." };
  await setSettings({ [RULE_KEYS.clockInEarly]: raw === "any" ? "any" : String(minutes) });
  forgetTimePrefs();
  await audit(
    "settings.clock_in_window",
    raw === "any" ? "Clock in now opens any time on the day of a shift." : `Clock in now opens ${minutes} minutes before a shift.`,
  );
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Admin settings › Scheduling › Availability Due Dates: one date per month (fields due-YYYY-MM); a blank box clears that month. */
export async function saveAvailabilityDueDates(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  // Only the months on the form change; the form shows 3 at a time, and past months' dates stay for the Late Availability report.
  const map: Record<string, string> = await availabilityDueDates();
  for (const [name, value] of form.entries()) {
    const month = /^due-(\d{4}-\d{2})$/.exec(name)?.[1];
    const day = String(value).trim();
    if (!month) continue;
    if (!day) {
      delete map[month];
      continue;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Pick a date for each month, or leave it blank." };
    map[month] = day;
  }
  await setSettings({ availabilityDueByMonth: JSON.stringify(map), availabilityDue: null });
  const n = Object.keys(map).length;
  await audit(
    "settings.availability_due",
    n ? `Set availability due dates for ${n} ${n === 1 ? "month" : "months"}.` : "Cleared the availability due dates.",
  );
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Admin settings › Time and Language: country, time zone, date and time format. */
export async function saveTimeLanguage(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const value = (k: string) => String(form.get(k) ?? "");
  const [country, timeZone, dateFormat, timeFormat] = ["country", "timeZone", "dateFormat", "timeFormat"].map(value);
  if (!isZone(country, timeZone)) return { error: "Pick a time zone in that country." };
  if (!DATE_FORMATS.some((f) => f.id === dateFormat) || !TIME_FORMATS.some((f) => f.id === timeFormat))
    return { error: "Pick a date and time format." };
  const weekStartsOn = value("weekStartsOn") || "0";
  if (!/^[0-6]$/.test(weekStartsOn)) return { error: "Pick the day weeks start on." };
  await setSettings({ country, timeZone, dateFormat, timeFormat, weekStartsOn });
  forgetTimePrefs();
  await audit(
    "settings.time_language",
    `Time and Language set to ${country}, ${timeZone}, ${dateFormat.toUpperCase()}, ${timeFormat}-hour, weeks from ${WEEKDAY_LONG[Number(weekStartsOn)]}.`,
  );
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** The most hours students, TES, PSC and full-time staff may be scheduled in a week. A blank box means no limit. */
export async function saveWeeklyLimits(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const read = (name: string) => {
    const raw = String(form.get(name) ?? "").trim();
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 && n <= 168 ? Math.round(n * 4) / 4 : undefined;
  };
  const limits = { student: read("student"), tes: read("tes"), full_time: read("full_time"), psc: read("psc") };
  if (Object.values(limits).includes(undefined)) return { error: "Enter hours between 1 and 168, or leave a box blank for no limit." };
  await setWeeklyLimits(limits as WeeklyLimits);
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Dates when weekly hour limits aren't enforced, like breaks when school isn't in session (Nov 30 list, Jake). */
export async function saveLimitOffDates(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const from = form.getAll("from").map(String);
  const to = form.getAll("to").map(String);
  const note = form.getAll("note").map((n) => String(n).trim().slice(0, 80));
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const ranges: LimitOffRange[] = [];
  for (let i = 0; i < from.length; i++) {
    if (!from[i] && !to[i]) continue;
    if (!day.test(from[i]) || !day.test(to[i])) return { error: "Pick both a first and a last day for each row." };
    if (to[i] < from[i]) return { error: "A last day can't come before its first day." };
    ranges.push({ from: from[i], to: to[i], ...(note[i] ? { note: note[i] } : {}) });
  }
  if (ranges.length > 40) return { error: "That's more than 40 stretches. Combine some." };
  await setLimitOffRanges(ranges);
  await audit(
    "settings.hours_limit_off",
    ranges.length ? `Hour limits are off on ${ranges.length} stretch(es) of dates.` : "Hour limits are enforced on every date.",
  );
  revalidatePath("/", "layout");
  return { ok: ranges.length ? "Saved. Limits aren't enforced on those dates." : "Saved. Limits are enforced on every date." };
}

/**
 * Admin settings › Sign-In › Require 2-Step for Administrators (Dec 23 2026). Off by default. Turning it on needs a start
 * date after today, so there is a grace period; before it, administrators see a reminder. Nobody is locked out: from the
 * start date an administrator without 2-Step Sign-In or Face ID works as an employee until they turn one on.
 */
export async function saveAdminTwoStep(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const on = form.get("on") === "on";
  const startsOn = String(form.get("startsOn") ?? "").trim();
  if (!on) {
    await setAdminTwoStepRule({ on: false, startsOn: /^\d{4}-\d{2}-\d{2}$/.test(startsOn) ? startsOn : null });
    await audit("settings.admin_two_step", "2-Step Sign-In is not required for administrators.");
    revalidatePath("/", "layout");
    return { ok: "Saved. 2-Step Sign-In is not required." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn) || Number.isNaN(Date.parse(`${startsOn}T00:00:00Z`))) return { error: "Pick the day it starts." };
  if (startsOn <= today()) return { error: "Pick a start day after today, so administrators have time to set it up." };
  await setAdminTwoStepRule({ on: true, startsOn });
  await audit("settings.admin_two_step", `2-Step Sign-In (or Face ID) is required for administrators starting ${startsOn}.`);
  revalidatePath("/", "layout");
  return { ok: `Saved. Administrators must use 2-Step Sign-In or Face ID starting ${formatDay(startsOn)}. Until then they see a reminder.` };
}

/** Admin settings › Activity: how long the activity log keeps entries. The nightly job removes older ones. */
export async function saveAuditKeep(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const raw = String(form.get("days") ?? "");
  const choice = LOG_KEEP_CHOICES.find((c) => String(c.days ?? "all") === raw);
  if (!choice) return { error: "Pick how long to keep the activity log." };
  await setSettings({ auditKeepDays: choice.days == null ? null : String(choice.days) });
  await audit(
    "settings.activity_keep",
    choice.days == null ? "The activity log keeps everything." : `The activity log keeps ${choice.label}; older entries are removed.`,
  );
  revalidatePath("/admin");
  return { ok: choice.days == null ? "Saved. Nothing is removed." : `Saved. Entries older than ${choice.label} are removed each night.` };
}

/** Admin settings › Scheduling › Pay Period (moved from Payroll, 2026-11-14): how long pay periods are, and for weekly and 2-week ones, the first day of any of them. */
export async function savePayPeriodStart(_prev: Result, form: FormData): Promise<Result> {
  await requirePower("payroll");
  const length = PERIOD_LENGTHS.find((p) => p.id === form.get("length"))?.id ?? "biweekly";
  const day = String(form.get("start") ?? "").trim();
  const counted = length === "weekly" || length === "biweekly";
  if (counted && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Pick the first day of a pay period." };
  await setSettings(counted ? { payPeriodStart: day, [RULE_KEYS.periodLength]: length } : { [RULE_KEYS.periodLength]: length });
  forgetTimePrefs();
  const label = PERIOD_LENGTHS.find((p) => p.id === length)!.label.toLowerCase();
  await audit("settings.pay_period", counted ? `Pay periods now run ${label} from ${day}.` : `Pay periods now run ${label}.`);
  revalidatePath("/payroll", "layout");
  revalidatePath("/admin");
  return { ok: "Saved." };
}

/** Admin settings › Scheduling › Kronos Unit: the dollars in one unit (Jake, 2026-10-21; moved from Payroll the same day). */
export async function saveUnitDollars(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const dollars = Number(String(form.get("dollars") ?? "").replace(/[$,\s]/g, ""));
  if (!Number.isFinite(dollars) || dollars <= 0 || dollars > 1000) return { error: "Enter the dollars in one unit, from 0.01 to 1,000." };
  const rounded = Math.round(dollars * 100) / 100;
  await setSettings({ [RULE_KEYS.unitDollars]: String(rounded) });
  forgetTimePrefs();
  await audit("settings.kronos_unit", "Changed the dollars in one Kronos unit (the amount isn't kept in the log).");
  revalidatePath("/payroll", "layout");
  revalidatePath("/admin");
  return { ok: `Saved. One unit is now $${rounded.toFixed(2)}.` };
}

/** Admin settings › Scheduling › Late Clock-Ins: when time sheets mark someone late, and what the report lists. */
export async function saveLateRules(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const pick = (name: string) => {
    const n = Number(form.get(name));
    return (LATE_CHOICES as readonly number[]).includes(n) ? n : undefined;
  };
  const lateAfter = pick("lateAfter");
  const from = pick("from");
  const to = form.get("to") === "off" ? null : pick("to");
  if (lateAfter === undefined || from === undefined || to === undefined) return { error: "Pick the minutes from the lists." };
  if (to !== null && to < from) return { error: "The report's last minute has to be at or after its first." };
  await setSettings({
    [RULE_KEYS.lateAfter]: String(lateAfter),
    [RULE_KEYS.lateReportFrom]: String(from),
    [RULE_KEYS.lateReportTo]: to === null ? "off" : String(to),
  });
  forgetTimePrefs();
  await audit(
    "settings.late",
    `Time sheets mark clock-ins late after ${lateAfter} minutes; Late Clock-Ins lists ${from}${to === null ? "+" : ` to ${to}`} minutes late.`,
  );
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Admin settings › Notifications › Shift Reminders: when the two reminders before a shift go out; either can be off. */
export async function saveReminderTimes(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const pick = (name: string, choices: readonly number[]) => {
    const raw = form.get(name);
    if (raw === "off") return null;
    const n = Number(raw);
    return choices.includes(n) ? n : undefined;
  };
  const first = pick("first", FIRST_REMINDER_CHOICES);
  const second = pick("second", SECOND_REMINDER_CHOICES);
  if (first === undefined || second === undefined) return { error: "Pick the times from the lists." };
  if (first !== null && second !== null && first <= second) return { error: "The first reminder has to go out before the second one." };
  await setSettings({
    [RULE_KEYS.reminderFirst]: first === null ? "off" : String(first),
    [RULE_KEYS.reminderSecond]: second === null ? "off" : String(second),
  });
  forgetTimePrefs();
  const say = (m: number | null) => (m === null ? "off" : `${duration(m)} before`);
  await audit("settings.reminders", `Shift reminders: first ${say(first)}, second ${say(second)}.`);
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

const FEATURE_NAMES: Record<keyof Features, string> = {
  clockIn: "Employees Clock In",
  slack: "Slack on the Dashboard",
  hourLimits: "Weekly Hour Limits",
  availabilityDue: "Availability Due Dates",
  autoClockOut: "Auto Clock-Out",
  leave: "the Leave tab",
  availability: "the Availability tab",
  matchup: "Matchup Preview",
  availabilityReminders: "Availability Reminders",
  pickups: "Shift Releases and Pickups",
  swaps: "Shift Swaps",
  birthdays: "Birthdays",
  staffContact: "Full-Time Staff See Emails and Staff Notes",
  boardPhones: "Phone Numbers on the Game Day Board",
  checklists: "Position Checklists",
  productionBooks: "Production Books",
  earnings: "What I've Earned",
  earningsDashboard: "What I've Earned on the Dashboard",
};

/** Admin settings: turning a part of the app on or off (src/lib/features.ts). */
export async function saveFeature(form: FormData) {
  await requireRole("admin");
  const key = String(form.get("feature")) as keyof Features;
  if (!(key in FEATURE_KEYS)) return;
  const on = form.get("on") === "1";
  // Position Checklists, Production Books and What I've Earned start off, so their settings say "on" when on; the others only say "off".
  const startsOff = key === "checklists" || key === "productionBooks" || key === "earnings" || key === "earningsDashboard";
  await setSettings({ [FEATURE_KEYS[key]]: startsOff ? (on ? "on" : null) : on ? null : "off" });
  forgetTimePrefs();
  await audit("settings.feature", `Turned ${FEATURE_NAMES[key]} ${on ? "on" : "off"}.`);
  revalidatePath("/", "layout");
}

/**
 * Auto Clock-Out: adding the office or a venue. The address is looked up; or,
 * from "Use My Location", the administrator's own spot is used.
 */
export async function addWorkPlace(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const name = String(form.get("name") ?? "")
    .trim()
    .slice(0, 80);
  const address = String(form.get("address") ?? "")
    .trim()
    .slice(0, 200);
  if (!name) return { error: "Give the place a name, like Office or Jordan-Hare Stadium." };
  const here = { lat: Number(form.get("lat")), lng: Number(form.get("lng")) };
  const typed = parseCoords(address);
  const at = form.get("lat") && Number.isFinite(here.lat) && Number.isFinite(here.lng) ? here : (typed ?? (address ? await geocode(address) : null));
  if (!at) {
    return address
      ? { error: "Couldn't find that address. Check it, or stand at the place and tap Use My Location." }
      : { error: "Enter the address, or stand at the place and tap Use My Location." };
  }
  const { places } = await autoClockOut();
  const place: Place = {
    id: String(Date.now()),
    name,
    address: address || `${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}`,
    lat: Math.round(at.lat * 1e6) / 1e6,
    lng: Math.round(at.lng * 1e6) / 1e6,
  };
  await setSettings({ workPlaces: JSON.stringify([...places, place]) });
  await audit("settings.auto_clock_out", `Added ${name} (${place.address}) to Auto Clock-Out.`);
  revalidatePath("/", "layout");
  return { ok: `Added ${name}.` };
}

export async function removeWorkPlace(form: FormData) {
  await requireRole("admin");
  const { places } = await autoClockOut();
  const gone = places.find((p) => p.id === form.get("id"));
  if (!gone) return;
  await setSettings({ workPlaces: JSON.stringify(places.filter((p) => p.id !== gone.id)) });
  await audit("settings.auto_clock_out", `Removed ${gone.name} from Auto Clock-Out.`);
  revalidatePath("/", "layout");
}

/** How far from the nearest place (in miles) before someone is clocked out; "" turns it off. */
export async function saveAutoClockOutMiles(form: FormData) {
  await requireRole("admin");
  const miles = Number(form.get("miles"));
  const on = (AUTO_CLOCK_OUT_MILES as readonly number[]).includes(miles);
  await setSettings({ autoClockOutMiles: on ? String(miles) : null });
  await audit("settings.auto_clock_out", on ? `Auto Clock-Out set to ${miles} miles.` : "Turned Auto Clock-Out off.");
  revalidatePath("/", "layout");
}

/** Auto Clock-Out's backup: minutes after a shift ends; "" turns it off. */
export async function saveBackupClockOut(form: FormData) {
  await requireRole("admin");
  const minutes = Number(form.get("minutes"));
  const on = (BACKUP_CLOCK_OUT_MINUTES as readonly number[]).includes(minutes);
  await setSettings({ backupClockOutMinutes: on ? String(minutes) : "off" });
  await audit("settings.auto_clock_out", on ? `Backup clock-out set to ${minutes} minutes after a shift ends.` : "Turned the backup clock-out off.");
  revalidatePath("/admin");
}

const template = z.object({
  subject: z.string().trim().min(1, "Give the email a subject.").max(200),
  body: z.string().trim().min(1, "Write the email message.").max(5000),
  pushTitle: z.string().trim().min(1, "Give the push a title.").max(120),
  pushBody: z.string().trim().min(1, "Write the push message.").max(500),
});
const notifyEventId = z.enum(notifyEvent.enumValues);

/** Admin settings › Notifications: one alert's email and push wording. `null` puts the starter wording back. */
export async function saveNotifyTemplate(event: string, input: unknown): Promise<Result> {
  await requireRole("admin");
  const which = notifyEventId.parse(event);
  const all = await notifyTemplates();
  let next = STARTER_TEMPLATES[which];
  if (input != null) {
    const parsed = template.safeParse(input);
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    next = parsed.data;
  }
  await saveNotifyTemplates({ ...all, [which]: next });
  const label = EVENTS.find((e) => e.id === which)?.label ?? which;
  await audit("settings.notify_template", input == null ? `Put back the starter wording for "${label}".` : `Changed the wording for "${label}".`);
  revalidatePath("/admin");
  return { ok: input == null ? "Starter wording put back." : "Saved. The next notifications use this wording." };
}

/** Sends this wording, filled in with made-up shifts, to the administrator's own email and push devices. */
export async function sendNotifyTemplatePreview(input: unknown): Promise<Result> {
  const me = await requireRole("admin");
  const parsed = template.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (isDemo()) return { ok: "The demo site doesn't send notifications. On your own site this sends the preview to your email and phone." };
  const base = process.env.APP_URL?.replace(/\/$/, "") ?? "";
  const data = { ...sampleData(`${base}/my/${me.scheduleToken}`), firstName: me.firstName, lastName: me.lastName, sender: me.name };
  const t = parsed.data;
  const body = fillTemplate(t.body, data);
  const [email, push] = await Promise.all([
    sendEmail(me.email, `[Preview] ${pushText(fillTemplate(t.subject, data)).split("\n")[0]}`, emailText(body), { html: emailHtml(body) }),
    sendPush(me.id, { title: pushText(fillTemplate(t.pushTitle, data)), body: pushText(fillTemplate(t.pushBody, data)).slice(0, 1000) }),
  ]);
  const parts = [
    email ? `Preview emailed to ${me.email}.` : "The preview email couldn't be sent.",
    push ? "Push sent." : "No push device is on for you.",
  ];
  return email || push ? { ok: parts.join(" ") } : { error: parts.join(" ") };
}

/** Admin settings › Scheduling › Scheduler Publishing: the show types (and Office Hours) schedulers may publish. */
export async function saveSchedulerPublish(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const known = new Set((await listShowTypes()).map((t) => t.id));
  const showTypeIds = [...new Set(form.getAll("showTypeIds").map(Number))].filter((id) => known.has(id));
  await setSchedulerPublish({ showTypeIds, hourlyOnly: form.get("hourlyOnly") === "on" });
  await audit("settings.scheduler_publish", "Changed what schedulers can publish.");
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Admin settings › Notifications › The Week Ahead: how often this administrator gets it. */
export async function saveWeekAhead(choice: string): Promise<Result> {
  const me = await requireRole("admin");
  if (!WEEK_AHEAD_CHOICES.some((c) => c.id === choice)) return { error: "Pick how often." };
  await setWeekAheadChoice(me.id, choice as WeekAheadChoice);
  revalidatePath("/admin");
  return { ok: "Saved." };
}

/** Admin settings › Notifications › The Week Ahead: the day and hour it goes out, for every administrator (Jake, 2026-10-21). */
export async function saveWeekAheadTime(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const day = Number(form.get("day"));
  const hour = Number(form.get("hour"));
  if (!Number.isInteger(day) || day < 0 || day > 6 || !Number.isInteger(hour) || hour < 0 || hour > 23) return { error: "Pick a day and a time." };
  await setSettings({ [RULE_KEYS.weekAheadDay]: String(day), [RULE_KEYS.weekAheadHour]: String(hour) });
  forgetTimePrefs();
  await audit(
    "settings.week_ahead_time",
    `The Week Ahead now goes out ${WEEKDAY_LONG[day]}s from ${formatTime(`2026-01-01 ${String(hour).padStart(2, "0")}:00:00`)}.`,
  );
  revalidatePath("/admin");
  return { ok: "Saved." };
}

const emailOk = (v: string) => z.string().email().max(200).safeParse(v).success;

/** Admin settings › Notifications › Email Sender: the name email comes from and where replies go (Jake, 2026-10-21). */
export async function saveEmailSender(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const fromName = String(form.get("fromName") ?? "")
    .replace(/["<>\r\n]/g, "")
    .trim()
    .slice(0, 60);
  // Several addresses are fine (Jake, 2026-10-21): split by commas, spaces or semicolons, and kept as "a@x.edu, b@x.edu".
  const replies = [
    ...new Set(
      String(form.get("replyTo") ?? "")
        .split(/[\s,;]+/)
        .filter(Boolean),
    ),
  ];
  const bad = replies.find((a) => !emailOk(a));
  if (bad) return { error: `"${bad}" isn't a whole email address.` };
  if (replies.length > 10) return { error: "Up to 10 addresses for replies." };
  const replyTo = replies.join(", ");
  await setSettings({ emailFromName: fromName || null, emailReplyTo: replyTo || null });
  await audit(
    "settings.email_sender",
    `Email now comes from "${fromName || "CallTime"}"${replyTo ? `, with ${replies.length === 1 ? "a reply address" : `${replies.length} reply addresses`}` : ""}.`,
  );
  revalidatePath("/admin");
  return { ok: "Saved." };
}

/** Admin settings › Notifications › Feedback Copies: who also gets Leave Feedback and Request a Feature emails. */
export async function saveFeedbackCopy(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const to = String(form.get("to") ?? "").trim();
  if (to && !emailOk(to)) return { error: "Enter a whole email address, or leave it blank." };
  await setSettings({ feedbackCopyTo: to || null });
  await audit(
    "settings.feedback_copy",
    to ? "Feedback and feature requests are now copied to an email address." : "Feedback and feature requests are no longer copied.",
  );
  revalidatePath("/admin");
  return { ok: to ? `Saved. Copies go to ${to}.` : "Saved. No copies." };
}

/** Admin settings › Notifications › Coverage Outlook (walkthrough, Dec 7): on or off for everyone. Off until turned on. */
export async function saveCoverageOutlook(form: FormData) {
  await requireRole("admin");
  const on = form.get("on") === "1";
  await setSettings({ [OUTLOOK_KEY]: on ? "on" : null });
  await audit("settings.feature", `Turned Coverage Outlook ${on ? "on" : "off"}.`);
  revalidatePath("/admin");
}

/** Emails this administrator the coming week's The Week Ahead now. */
export async function previewWeekAhead(): Promise<Result> {
  const me = await requireRole("admin");
  if (isDemo()) return { error: "The demo site doesn't send email." };
  const { sent } = await sendWeekAheadPreview(me.id, me.email);
  return sent ? { ok: `Sent to ${me.email}.` } : { error: "It couldn't be emailed. Check the email setup above." };
}

/**
 * Admin settings › Scheduling › Scheduler Alerts: turns release and pickup emails on or off for
 * schedulers (one, or every scheduler when `personId` is "all"). Returns who has them now.
 */
export async function saveSchedulerAlert(personId: number | "all", on: boolean): Promise<{ ids: number[] }> {
  await requireRole("admin");
  const db = await getDb();
  const schedulers = await db.select({ id: people.id, name: people.name }).from(people).where(eq(people.role, "scheduler"));
  const valid = new Set(schedulers.map((s) => s.id));
  const current = new Set((await schedulerAlertIds()).filter((id) => valid.has(id)));
  const targets = personId === "all" ? [...valid] : valid.has(personId) ? [personId] : [];
  for (const id of targets) {
    if (on) current.add(id);
    else current.delete(id);
  }
  await setSchedulerAlertIds([...current]);
  const who = personId === "all" ? "every scheduler" : (schedulers.find((s) => s.id === personId)?.name ?? "a scheduler");
  await audit("settings.scheduler_alerts", `Turned release and pickup emails ${on ? "on" : "off"} for ${who}.`);
  revalidatePath("/admin");
  return { ids: [...current] };
}

/** Admin settings › Integration › Matchup Preview: the school whose games these are (Jake, 2026-10-26). */
export async function saveMatchupSchool(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const school = String(form.get("school") ?? "")
    .trim()
    .slice(0, 80);
  if (!school) return { error: "Type your school's name, like Auburn." };
  const found = await espnSchoolName(school);
  if (found === null) return { error: `ESPN doesn't have a school called "${school}". Try the name ESPN uses, like "Ole Miss" or "Texas A&M".` };
  await setSettings({ matchupSchool: school === DEFAULT_MATCHUP_SCHOOL ? null : school });
  await audit("settings.matchup", `Set Matchup Preview's school to ${school}.`);
  revalidatePath("/admin");
  return {
    ok: found ? `Saved. Previews are for ${found}.` : `Saved. ESPN couldn't be reached to check the name, so it'll be checked on the first preview.`,
  };
}

/** Rules saved by the round 3 settings forms (Jake, 2026-11-01), each with what the activity log calls it. */
const CHOICE_RULES: Partial<Record<keyof Rules, string>> = {
  gradSpring: "Spring graduation month",
  gradSummer: "Summer graduation month",
  gradFall: "Fall graduation month",
  clockOutGrace: "Forgotten clock-out flag",
  noShiftLimit: "No-shift clock-in limit",
  comeLate: "Can come late window",
  nearLimit: "Near hour limit warning",
  certWarnDays: "Certification warning",
  birthdayHour: "Birthday greeting hour",
  swapDays: "Swap reach",
  leaveMaxDays: "Longest leave",
  releaseCutoff: "No releases within",
  pickupApproval: "Pickup approval",
  swapApproval: "Swap approval",
  leaveApproval: "Leave approval",
  earningsCheck: "What I've Earned opens when",
  sessionDays: "Sign-in length",
  adminSessionDays: "Administrator sign-in length",
  lockAttempts: "Wrong passwords before waiting",
  lockMinutes: "Wait after wrong passwords",
  codeMinutes: "Emailed code length",
  passwordMin: "Shortest password",
  tardyWarnAt: "Tardy warning count",
  termSummer: "Summer term start month",
  termFall: "Fall term start month",
  overtimeAfter: "Overtime after",
  lateOpensBefore: "Running Late opens before",
  lateOpensAfter: "Running Late stays open after",
  runLateMax: "Longest Running Late",
  checklistKeepDays: "Keep Checklist ticks",
  undoHours: "Undo a delete for",
  changesDay: "What Changed This Week day",
  changesHour: "What Changed This Week hour",
  quietFrom: "Quiet Hours start",
  quietTo: "Quiet Hours end",
  gameStart: "New Game start",
  gameOnAir: "New Game on air",
  gameEnd: "New Game end",
};

/** Admin settings: saves any of the dropdown rules above that the form sends; each value must be one of its choices. */
export async function saveRuleChoices(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const values: Record<string, string> = {};
  const said: string[] = [];
  for (const [key, label] of Object.entries(CHOICE_RULES) as [keyof Rules, string][]) {
    const raw = form.get(key);
    if (typeof raw !== "string") continue;
    if (String(parseRules({ [RULE_KEYS[key]]: raw })[key]) !== raw) return { error: `Pick one of the choices for ${label.toLowerCase()}.` };
    values[RULE_KEYS[key]] = raw;
    said.push(`${label}: ${raw}`);
  }
  if (!said.length) return { error: "Nothing to save." };
  const next = parseRules({ ...currentRuleValues(), ...values });
  if (!(next.gradSpring < next.gradSummer && next.gradSummer < next.gradFall))
    return { error: "Spring has to come before Summer, and Summer before Fall." };
  if (!(next.termSummer > 1 && next.termSummer < next.termFall)) return { error: "Summer has to start after January and before Fall starts." };
  if (!(next.gameStart <= next.gameOnAir && next.gameOnAir <= next.gameEnd))
    return { error: "A game starts before it goes on air, and goes on air before it ends." };
  await setSettings(values);
  forgetTimePrefs();
  await audit("settings.rules", `${said.join(" · ")}.`);
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** The rules as they're saved now, by app_settings key. */
const currentRuleValues = () =>
  Object.fromEntries((Object.keys(RULE_KEYS) as (keyof Rules)[]).map((k) => [RULE_KEYS[k], String(rules()[k] ?? "off")]));

/** Admin settings › Customization › Dashboard: hide or show one panel for everyone (Jake, 2026-11-01). */
export async function saveDashboardPanel(form: FormData) {
  await requireRole("admin");
  const panel = String(form.get("panel")) as WidgetId;
  const widget = WIDGETS.find((w) => w.id === panel);
  if (!widget) return;
  const on = form.get("on") === "1";
  const { off } = await dashboardDepartment();
  await saveDashboardOff(on ? off.filter((id) => id !== panel) : [...off.filter((id) => id !== panel), panel]);
  await audit("settings.dashboard", `${on ? "Showed" : "Hid"} ${widget.label} on everyone's Dashboard.`);
  revalidatePath("/", "layout");
}

/** Admin settings › Customization › Dashboard: back to CallTime's own starting layout. */
export async function clearDashboardStart() {
  await requireRole("admin");
  await saveDashboardStart(null);
  await audit("settings.dashboard", "Cleared the Dashboard starting layout.");
  revalidatePath("/", "layout");
}

/** Admin settings › Customization › Tab Names (Jake, 2026-11-01). A blank box keeps CallTime's name. */
export async function saveTabNamesForm(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const names = Object.fromEntries(TABS.map((t) => [t.key, String(form.get(t.key) ?? "")]));
  await saveTabNames(names);
  const changed = TABS.filter((t) => names[t.key].trim() && names[t.key].trim() !== t.label);
  await audit(
    "settings.tabs",
    changed.length
      ? `Tab names: ${changed.map((t) => `${t.label} → ${names[t.key].trim().slice(0, MAX_TAB_NAME)}`).join(", ")}.`
      : "Tab names back to CallTime's.",
  );
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Admin settings › Scheduling › Game Day Contact (Jake, 2026-11-17): who crew call from Call on game day. */
export async function saveGameDayContact(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const raw = String(form.get("personId") ?? "").trim();
  if (!raw) {
    await setSettings({ [GAME_DAY_CONTACT_KEY]: null });
    await audit("settings.game_day_contact", "No Game Day Contact: crew no longer see a Call button on game day.");
    revalidatePath("/", "layout");
    return { ok: "Saved. No Call button on game day." };
  }
  const personId = Number(raw);
  const db = await getDb();
  const [p] = Number.isInteger(personId) ? await db.select().from(people).where(eq(people.id, personId)) : [];
  if (!p || !p.active) return { error: "Pick someone on the staff." };
  if (!p.phone?.trim()) return { error: `${p.firstName} has no phone number. Add one on their Staff page first.` };
  await setSettings({ [GAME_DAY_CONTACT_KEY]: String(p.id) });
  await audit("settings.game_day_contact", `${p.firstName} ${p.lastName} is now the Game Day Contact.`, { personId: p.id });
  revalidatePath("/", "layout");
  return { ok: `Saved. Crew see Call ${p.firstName} on game day.` };
}

/**
 * Admin settings › Scheduling › Call Times (Jake, 2026-11-24): the rules that set each crew member's call time
 * from the game time. `rules` is the editor's list as JSON; `reset` goes back to the starting rules.
 */
export async function saveCallRules(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  if (form.get("reset") === "1") {
    await setSettings({ [CALL_RULES_KEY]: null });
    await audit("settings.call_rules", "Put the Call Time Rules back to the starting rules.");
    revalidatePath("/", "layout");
    return { ok: "Back to the starting rules." };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("rules") ?? "[]"));
  } catch {
    return { error: "Those rules couldn't be read. Refresh the page and try again." };
  }
  const [shows, places] = await Promise.all([listShowTypes(), listPositions()]);
  const knownShows = new Set(shows.map((t) => t.id));
  const knownPositions = new Set(places.map((p) => p.id));
  const sent = Array.isArray(raw) ? raw.length : 0;
  const list = cleanRules(raw);
  if (list.some((r) => r.showTypeIds.some((id) => !knownShows.has(id)) || r.positionIds.some((id) => !knownPositions.has(id))))
    return { error: "A show type or position in these rules was just deleted. Refresh the page and try again." };
  if (list.length !== sent) return { error: `Give every rule a call between 0 and ${MAX_CALL_MINUTES / 60} hours before the game.` };
  await setSettings({ [CALL_RULES_KEY]: JSON.stringify({ on: form.get("on") === "on", rules: list }) });
  await audit(
    "settings.call_rules",
    `Saved the Call Time Rules (${list.length} ${list.length === 1 ? "rule" : "rules"}${form.get("on") === "on" ? "" : ", off"}).`,
  );
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}
