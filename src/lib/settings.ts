import "server-only";
import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, type PersonType } from "@/db/schema";
import { DEFAULT_NAV_COLOR, normalizeHex, textOn } from "@/lib/colors";

export { NAV_COLOR_CHOICES } from "@/lib/colors";

// Department branding set on Admin settings: the color of the tab bars, an
// optional secondary color for the bar across the top of every page, and a
// logo for the top left. The logo is stored base64-encoded in app_settings.

export type Branding = { navColor: string; navText: string; topColor: string | null; topText: string | null; logoUrl: string | null };

export async function getBranding(): Promise<Branding> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["navColor", "topColor", "logoVersion"]));
  const get = (k: string) => rows.find((r) => r.key === k)?.value;
  const navColor = normalizeHex(get("navColor") ?? "") ?? DEFAULT_NAV_COLOR;
  const topColor = normalizeHex(get("topColor") ?? "");
  const version = get("logoVersion");
  return {
    navColor,
    navText: textOn(navColor),
    topColor,
    topText: topColor && textOn(topColor),
    logoUrl: version ? `/brand/logo?v=${version}` : null,
  };
}

export async function getLogo() {
  const db = await getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["logo", "logoType"]));
  const data = rows.find((r) => r.key === "logo")?.value;
  const type = rows.find((r) => r.key === "logoType")?.value;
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
export type WeeklyLimits = Record<PersonType, number | null>;
export const DEFAULT_WEEKLY_LIMITS: WeeklyLimits = { student: 20, tes: 29, full_time: null };
const LIMIT_KEYS: Record<PersonType, string> = { student: "hoursLimitStudent", tes: "hoursLimitTes", full_time: "hoursLimitFullTime" };

export async function weeklyLimits(): Promise<WeeklyLimits> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, Object.values(LIMIT_KEYS)));
  const out = { ...DEFAULT_WEEKLY_LIMITS };
  for (const type of Object.keys(LIMIT_KEYS) as PersonType[]) {
    const row = rows.find((r) => r.key === LIMIT_KEYS[type]);
    // Stored as "" for no limit, so a cleared box doesn't fall back to the default.
    if (row) out[type] = row.value === "" ? null : Number(row.value);
  }
  return out;
}

// How many minutes before a shift starts crew can clock in, picked on Admin
// settings (Jake, 2026-10-14).
export const CLOCK_IN_EARLY_CHOICES = [5, 10, 15] as const;
export const DEFAULT_CLOCK_IN_EARLY = 5;

export async function clockInEarlyMinutes(): Promise<number> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["clockInEarlyMinutes"]));
  const n = Number(row?.value);
  return (CLOCK_IN_EARLY_CHOICES as readonly number[]).includes(n) ? n : DEFAULT_CLOCK_IN_EARLY;
}

/** When employees' availability is due (Admin settings › Scheduling, Jake 2026-10-15), "YYYY-MM-DD", or null when none is set. */
export async function availabilityDueDate(): Promise<string | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["availabilityDue"]));
  return row?.value && /^\d{4}-\d{2}-\d{2}$/.test(row.value) ? row.value : null;
}

export async function setWeeklyLimits(limits: WeeklyLimits) {
  await setSettings(
    Object.fromEntries((Object.keys(LIMIT_KEYS) as PersonType[]).map((t) => [LIMIT_KEYS[t], limits[t] == null ? "" : String(limits[t])])),
  );
}
