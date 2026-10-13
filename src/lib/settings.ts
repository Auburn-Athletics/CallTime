import "server-only";
import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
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
