import "server-only";
import { parseAdminTwoStep, type AdminTwoStepRule } from "@/lib/admin-two-step";
import { cleanTabNames, type TabNames } from "@/lib/tab-names";
import { parsePrefs, WIDGETS, type DashboardPrefs, type WidgetId } from "@/lib/dashboard-prefs";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, people, type PersonType } from "@/db/schema";
import { DEFAULT_NAV_COLOR, normalizeHex, textOn } from "@/lib/colors";
import { features } from "@/lib/features";
import { typeHourLimit } from "@/lib/employee-types";
import type { Place } from "@/lib/geo";
import { LOG_KEEP_CHOICES } from "@/lib/settings-choices";

export { NAV_COLOR_CHOICES } from "@/lib/colors";

// Department branding set on Admin settings: the color of the tab bars, an
// optional secondary color for the bar across the top of every page, and a
// logo for the top left. The logo is stored base64-encoded in app_settings.

export type Branding = {
  /** The department's name (Admin settings › Customization, Jake 2026-10-21); null shows "CallTime". */
  departmentName: string | null;
  navColor: string;
  navText: string;
  topColor: string | null;
  topText: string | null;
  logoUrl: string | null;
  background: Background | null;
};

/**
 * A picture or logo behind every signed-in page (Admin settings › Customization,
 * Jake 2026-10-15). Faded unless the administrator turns fading off. "fill"
 * covers the whole page (a photo); "center" sits in the middle (a logo).
 */
export type Background = { url: string; faded: boolean; fit: "fill" | "center" };

export async function getBranding(): Promise<Branding> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["departmentName", "navColor", "topColor", "logoVersion", "bgVersion", "bgFade", "bgFit"]));
  const get = (k: string) => rows.find((r) => r.key === k)?.value;
  const navColor = normalizeHex(get("navColor") ?? "") ?? DEFAULT_NAV_COLOR;
  const topColor = normalizeHex(get("topColor") ?? "");
  const version = get("logoVersion");
  return {
    departmentName: get("departmentName")?.trim() || null,
    navColor,
    navText: textOn(navColor),
    topColor,
    topText: topColor && textOn(topColor),
    logoUrl: version ? `/brand/logo?v=${version}` : null,
    background: get("bgVersion")
      ? { url: `/brand/background?v=${get("bgVersion")}`, faded: get("bgFade") !== "off", fit: get("bgFit") === "center" ? "center" : "fill" }
      : null,
  };
}

/** The department's name, or null when none is set. */
export async function departmentName() {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["departmentName"]));
  return row?.value.trim() || null;
}

/**
 * Who email comes from (Admin settings › Notifications › Email Sender, Jake 2026-10-21): the name people see
 * and where replies go; and who else gets Leave Feedback and Request a Feature. null = not set.
 */
export type EmailSender = { fromName: string | null; replyTo: string | null; feedbackCopy: string | null };

export async function emailSender(): Promise<EmailSender> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["emailFromName", "emailReplyTo", "feedbackCopyTo"]));
  const v = (k: string) => rows.find((r) => r.key === k)?.value.trim() || null;
  return { fromName: v("emailFromName"), replyTo: v("emailReplyTo"), feedbackCopy: v("feedbackCopyTo") };
}

/**
 * The Game Day Contact (Admin settings › Scheduling, Jake 2026-11-17): the person crew call from Call Producer on game
 * day. Only someone active with a phone number counts. null = not set, and no Call button shows.
 */
export const GAME_DAY_CONTACT_KEY = "gameDayContactId";

export async function gameDayContactId(): Promise<number | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [GAME_DAY_CONTACT_KEY]));
  const n = Number(row?.value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function gameDayContact(): Promise<{ id: number; firstName: string; lastName: string; phone: string } | null> {
  const id = await gameDayContactId();
  if (!id) return null;
  const db = await getDb();
  const [p] = await db
    .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, phone: people.phone, active: people.active })
    .from(people)
    .where(eq(people.id, id));
  return p?.active && p.phone?.trim() ? { id: p.id, firstName: p.firstName, lastName: p.lastName, phone: p.phone.trim() } : null;
}

/** The logo ("logo") or background picture ("bg"), stored base64-encoded with its type. */
export async function getLogo(kind: "logo" | "bg" = "logo") {
  const db = await getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [kind, `${kind}Type`]));
  const data = rows.find((r) => r.key === kind)?.value;
  const type = rows.find((r) => r.key === `${kind}Type`)?.value;
  return data && type ? { data: Buffer.from(data, "base64"), type } : null;
}

export async function setSettings(values: Record<string, string | null>) {
  const db = await getDb();
  for (const [key, value] of Object.entries(values)) {
    if (value == null) await db.delete(appSettings).where(inArray(appSettings.key, [key]));
    else await db.insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value } });
  }
}

// The most hours each kind of employee may be scheduled in a week (Sunday to
// Saturday), set on Admin settings. Picking up a released or open shift that
// would go over it isn't offered. null means no limit.
export type WeeklyLimits = Record<PersonType, number | null> & {
  /** Dates when limits aren't enforced, such as breaks (Nov 30 list, Jake). */
  off?: LimitOffRange[];
};
/** A stretch of days (inclusive) when weekly hour limits aren't enforced. */
export type LimitOffRange = { from: string; to: string; note?: string };
const LIMIT_OFF_KEY = "hoursLimitOff";

/** The stretches Admin settings › Scheduling says hour limits are off (school not in session), in date order. */
export async function limitOffRanges(): Promise<LimitOffRange[]> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [LIMIT_OFF_KEY]));
  if (!row) return [];
  try {
    const list = JSON.parse(row.value) as unknown;
    return (Array.isArray(list) ? list : [])
      .filter((r): r is LimitOffRange => !!r && /^\d{4}-\d{2}-\d{2}$/.test(r.from) && /^\d{4}-\d{2}-\d{2}$/.test(r.to) && r.to >= r.from)
      .map((r) => ({ from: r.from, to: r.to, note: typeof r.note === "string" ? r.note.slice(0, 80) : undefined }))
      .sort((a, b) => a.from.localeCompare(b.from));
  } catch {
    return [];
  }
}

export async function setLimitOffRanges(ranges: LimitOffRange[]) {
  await setSettings({ [LIMIT_OFF_KEY]: ranges.length ? JSON.stringify(ranges) : null });
}

/** Whether weekly hour limits are off on this day. */
export const limitsOffOn = (limits: Pick<WeeklyLimits, "off">, day: string) => !!limits.off?.some((r) => day >= r.from && day <= r.to);
export const DEFAULT_WEEKLY_LIMITS: WeeklyLimits = { student: 20, tes: 29, full_time: null, psc: null };
const LIMIT_KEYS: Record<PersonType, string> = {
  student: "hoursLimitStudent",
  tes: "hoursLimitTes",
  full_time: "hoursLimitFullTime",
  psc: "hoursLimitPsc",
};

export async function weeklyLimits(): Promise<WeeklyLimits> {
  const db = await getDb();
  // Turned off in Admin settings › Scheduling (Jake, 2026-10-15): no one has a limit.
  if (!features().hourLimits) return { student: null, tes: null, full_time: null, psc: null };
  const off = await limitOffRanges();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, Object.values(LIMIT_KEYS)));
  const out: WeeklyLimits = { ...DEFAULT_WEEKLY_LIMITS, off };
  for (const type of Object.keys(LIMIT_KEYS) as PersonType[]) {
    const row = rows.find((r) => r.key === LIMIT_KEYS[type]);
    // Stored as "" for no limit, so a cleared box doesn't fall back to the default.
    if (row) out[type] = row.value === "" ? null : Number(row.value);
  }
  return out;
}

/** A person's weekly hour limit: their own, else their kind's; none at all when hour limits are turned off. */
export const personLimit = (
  p: { type: PersonType; weeklyHourLimit: number | null; employeeTypeId?: number | null },
  limits: WeeklyLimits,
  /** The day it's for: no limit on days the department turned limits off (Nov 30 list, Jake). */
  day?: string,
) => {
  if (!features().hourLimits) return null;
  if (day && limitsOffOn(limits, day)) return null;
  if (p.weeklyHourLimit != null) return p.weeklyHourLimit;
  // Their employee type's own limit (Staff › Employee Types, Jake 2026-11-01), else its works-like kind's.
  const own = typeHourLimit(p.employeeTypeId);
  return own !== undefined ? own : limits[p.type];
};

/** Whether the Dashboard shows Game Day Weather (Admin settings › Integration, Jake 2026-10-15). On unless turned off. */
/** Where Game Day Weather is for (Admin settings › Integration, Jake 2026-10-21). */
export type WeatherPlace = { name: string; lat: number; lng: number };

/** Auburn, Alabama, unless WEATHER_LAT and WEATHER_LON say otherwise. */
export const DEFAULT_WEATHER_PLACE: WeatherPlace = {
  name: process.env.WEATHER_PLACE_NAME ?? (process.env.WEATHER_LAT ? "Your area" : "Auburn, Alabama"),
  lat: Number(process.env.WEATHER_LAT) || 32.6025,
  lng: Number(process.env.WEATHER_LON) || -85.4898,
};

export async function weatherPlace(): Promise<WeatherPlace> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["weatherPlace"]));
  try {
    const p = row && (JSON.parse(row.value) as WeatherPlace);
    if (p && typeof p.name === "string" && Number.isFinite(p.lat) && Number.isFinite(p.lng)) return p;
  } catch {}
  return DEFAULT_WEATHER_PLACE;
}

export async function weatherEnabled(): Promise<boolean> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["weather"]));
  return row?.value !== "off";
}

/**
 * The first day of a pay period (Payroll › Pay Period, Jake 2026-10-15:
 * payroll is due every 2 weeks). Periods run 14 days from it, before and after.
 */
export async function payPeriodStart(fallback: string): Promise<string> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["payPeriodStart"]));
  return isDay(row?.value) ? row.value : fallback;
}

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * When each month's availability is due (Admin settings › Scheduling, Jake
 * 2026-10-15: the date can differ by month), as { "2026-11": "2026-10-25" }:
 * November's availability is due October 25. A single due date saved before
 * months existed counts for the month after it.
 */
export async function availabilityDueDates(): Promise<Record<string, string>> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["availabilityDueByMonth", "availabilityDue"]));
  const map: Record<string, string> = {};
  try {
    const saved = JSON.parse(rows.find((r) => r.key === "availabilityDueByMonth")?.value ?? "{}") as Record<string, unknown>;
    for (const [month, day] of Object.entries(saved)) if (/^\d{4}-\d{2}$/.test(month) && isDay(day)) map[month] = day;
  } catch {}
  const single = rows.find((r) => r.key === "availabilityDue")?.value;
  if (!Object.keys(map).length && isDay(single)) {
    const d = new Date(`${single.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + 1);
    map[d.toISOString().slice(0, 7)] = single;
  }
  return map;
}

export async function setWeeklyLimits(limits: WeeklyLimits) {
  await setSettings(
    Object.fromEntries((Object.keys(LIMIT_KEYS) as PersonType[]).map((t) => [LIMIT_KEYS[t], limits[t] == null ? "" : String(limits[t])])),
  );
}

/**
 * Auto Clock-Out (Admin settings › Scheduling, Jake 2026-10-16): the office and
 * venues, and how many miles from the nearest one someone on the clock can be
 * before they're clocked out. Off when there's no distance or no places.
 */
export const AUTO_CLOCK_OUT_MILES = [0.25, 0.5, 1, 2, 3, 5, 10] as const;

export async function autoClockOut(): Promise<{ places: Place[]; miles: number | null }> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["workPlaces", "autoClockOutMiles"]));
  let places: Place[] = [];
  try {
    places = JSON.parse(rows.find((r) => r.key === "workPlaces")?.value ?? "[]") as Place[];
  } catch {}
  const miles = Number(rows.find((r) => r.key === "autoClockOutMiles")?.value);
  return { places, miles: (AUTO_CLOCK_OUT_MILES as readonly number[]).includes(miles) ? miles : null };
}

/** Whether Auto Clock-Out by distance is on and set up: a distance and at least one place. */
export async function autoClockOutOn() {
  if (!features().autoClockOut) return false;
  const { places, miles } = await autoClockOut();
  return miles != null && places.length > 0;
}

/**
 * How long after a shift ends someone still on the clock is clocked out (Auto
 * Clock-Out's backup). 1 hour unless changed (Jake, 2026-10-16); null: turned off.
 */
export const BACKUP_CLOCK_OUT_MINUTES = [30, 60, 120, 180] as const;

export async function backupClockOutMinutes(): Promise<number | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["backupClockOutMinutes"]));
  if (!row) return 60;
  const n = Number(row.value);
  return (BACKUP_CLOCK_OUT_MINUTES as readonly number[]).includes(n) ? n : null;
}

/**
 * What schedulers may publish (Admin settings › Scheduling, Jake 2026-10-21), always only within the
 * show types and positions they schedule. showTypeIds null means the starting choice: every training
 * show type (one with "train" in its name). hourlyOnly covers Office Hours and other clock-in-anytime positions.
 */
export type SchedulerPublish = { showTypeIds: number[] | null; hourlyOnly: boolean };
const SCHEDULER_PUBLISH_KEY = "schedulerPublish";

export async function schedulerPublish(): Promise<SchedulerPublish> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [SCHEDULER_PUBLISH_KEY]));
  try {
    const saved = row ? (JSON.parse(row.value) as Partial<SchedulerPublish>) : {};
    return {
      showTypeIds: Array.isArray(saved.showTypeIds) ? saved.showTypeIds.filter(Number.isInteger) : null,
      hourlyOnly: saved.hourlyOnly ?? true,
    };
  } catch {
    return { showTypeIds: null, hourlyOnly: true };
  }
}

export async function setSchedulerPublish(rules: { showTypeIds: number[]; hourlyOnly: boolean }) {
  await setSettings({ [SCHEDULER_PUBLISH_KEY]: JSON.stringify(rules) });
}

/**
 * Schedulers who get an email when someone releases a shift or asks to pick one up in the show types
 * and positions they schedule (Jake, 2026-10-21). Administrators pick them; nobody to start.
 */
const SCHEDULER_ALERTS_KEY = "schedulerAlerts";

export async function schedulerAlertIds(): Promise<number[]> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [SCHEDULER_ALERTS_KEY]));
  try {
    const ids = row ? JSON.parse(row.value) : [];
    return Array.isArray(ids) ? ids.filter(Number.isInteger) : [];
  } catch {
    return [];
  }
}

export async function setSchedulerAlertIds(ids: number[]) {
  await setSettings({ [SCHEDULER_ALERTS_KEY]: JSON.stringify([...new Set(ids)].sort((a, b) => a - b)) });
}

/**
 * The code in the new-hire sign-up link (/join?code=…, 2026-10-22), so only people sent the
 * link can make a profile. Made the first time it's needed; an administrator can replace it
 * (Staff › New hire link › Get a New Link), which stops the old link working.
 */
const JOIN_CODE_KEY = "joinCode";

export async function joinCode(): Promise<string> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [JOIN_CODE_KEY]));
  if (row?.value) return row.value;
  const { randomBytes } = await import("node:crypto");
  await db
    .insert(appSettings)
    .values({ key: JOIN_CODE_KEY, value: randomBytes(9).toString("base64url") })
    .onConflictDoNothing();
  const [saved] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [JOIN_CODE_KEY]));
  return saved.value;
}

export async function newJoinCode(): Promise<string> {
  const { randomBytes } = await import("node:crypto");
  const value = randomBytes(9).toString("base64url");
  const db = await getDb();
  await db.insert(appSettings).values({ key: JOIN_CODE_KEY, value }).onConflictDoUpdate({ target: appSettings.key, set: { value } });
  return value;
}

/**
 * Matchup Preview (Jake, 2026-10-26): the school whose games these are, as sports sites name it
 * (Admin settings › Integration). Auburn unless it's been changed, or MATCHUP_SCHOOL is set.
 */
export const DEFAULT_MATCHUP_SCHOOL = process.env.MATCHUP_SCHOOL ?? "Auburn";
export async function matchupSchool(): Promise<string> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["matchupSchool"]));
  return row?.value.trim() || DEFAULT_MATCHUP_SCHOOL;
}

const DASHBOARD_START = "dashboardStart";
const DASHBOARD_OFF = "dashboardOff";

/**
 * The Dashboard for the whole department (Jake, 2026-11-01): the starting layout
 * for anyone who hasn't customized theirs, and panels hidden for everyone.
 */
export async function dashboardDepartment(): Promise<{ start: DashboardPrefs | null; off: WidgetId[] }> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [DASHBOARD_START, DASHBOARD_OFF]));
  const v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const start = v[DASHBOARD_START] ? parsePrefs(v[DASHBOARD_START]) : null;
  let off: WidgetId[] = [];
  try {
    const list = JSON.parse(v[DASHBOARD_OFF] ?? "[]");
    off = WIDGETS.map((w) => w.id).filter((id) => Array.isArray(list) && list.includes(id));
  } catch {}
  return { start, off };
}

export async function saveDashboardStart(prefs: DashboardPrefs | null) {
  await setSettings({ [DASHBOARD_START]: prefs ? JSON.stringify(prefs) : null });
}

export async function saveDashboardOff(off: WidgetId[]) {
  await setSettings({ [DASHBOARD_OFF]: off.length ? JSON.stringify(off) : null });
}

const TAB_NAMES = "tabNames";

/** Tab names the department changed (Admin settings › Customization, Jake 2026-11-01). */
export async function tabNames(): Promise<TabNames> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [TAB_NAMES]));
  try {
    return cleanTabNames(JSON.parse(row?.value ?? "{}"));
  } catch {
    return {};
  }
}

export async function saveTabNames(names: TabNames) {
  const clean = cleanTabNames(names);
  await setSettings({ [TAB_NAMES]: Object.keys(clean).length ? JSON.stringify(clean) : null });
}

export async function auditKeepDays(): Promise<number | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["auditKeepDays"]));
  const n = Number(row?.value);
  return LOG_KEEP_CHOICES.some((c) => c.days === n) ? n : null;
}

const ADMIN_TWO_STEP_KEY = "adminTwoStep";

/** Admin settings › Sign-In › Require 2-Step for Administrators (off unless an administrator turns it on and picks a start date). */
export async function adminTwoStepRule(): Promise<AdminTwoStepRule> {
  const db = await getDb();
  const [row] = await db.select().from(appSettings).where(inArray(appSettings.key, [ADMIN_TWO_STEP_KEY]));
  return parseAdminTwoStep(row?.value);
}

export async function setAdminTwoStepRule(rule: AdminTwoStepRule) {
  await setSettings({ [ADMIN_TWO_STEP_KEY]: rule.on || rule.startsOn ? JSON.stringify(rule) : null });
}
