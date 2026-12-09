import "server-only";
import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { OPERATOR } from "@/lib/legal";

// The department's support contact and help links (Dec 8 review, Jake). Admin settings › Customization › Contact and Help.
// Until one is saved, the policy pages point to CallTime's own contact (src/lib/legal.ts).

export type HelpLink = { label: string; url: string };
export type SupportContact = { name: string; email: string; phone: string; links: HelpLink[]; saved: boolean };

export const CONTACT_KEY = "supportContact";
export const MAX_HELP_LINKS = 6;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 120;
/** Links are https only: an administrator can't put a script or another kind of address on every page. */
export const isHttps = (v: string) => {
  try {
    return new URL(v).protocol === "https:" && v.length <= 300;
  } catch {
    return false;
  }
};

/** One link per line, "Label | https://address". Returns the good ones, or the first bad line's number. */
export function parseLinks(raw: string): { links: HelpLink[] } | { badLine: number } {
  const links: HelpLink[] = [];
  const lines = raw.split(/\r?\n/).filter((l) => l.trim());
  for (const [i, line] of lines.entries()) {
    const [label, ...rest] = line.split("|");
    const url = rest.join("|").trim();
    if (!text(label, 60) || !isHttps(url)) return { badLine: i + 1 };
    links.push({ label: text(label, 60), url });
  }
  return links.length > MAX_HELP_LINKS ? { badLine: MAX_HELP_LINKS + 1 } : { links };
}

export function readContact(raw: string | undefined): SupportContact {
  const none: SupportContact = { ...OPERATOR, phone: "", links: [], saved: false };
  if (!raw) return none;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const email = text(v.email, 120);
    const links = (Array.isArray(v.links) ? v.links : [])
      .map((l) => ({ label: text((l as HelpLink)?.label, 60), url: text((l as HelpLink)?.url, 300) }))
      .filter((l) => l.label && isHttps(l.url))
      .slice(0, MAX_HELP_LINKS);
    return {
      name: text(v.name, 80) || OPERATOR.name,
      email: isEmail(email) ? email : OPERATOR.email,
      phone: text(v.phone, 60),
      links,
      saved: true,
    };
  } catch {
    return none;
  }
}

/** Who the policy pages, the Accessibility page and the Status page send questions to, plus the department's help links. */
export async function supportContact(): Promise<SupportContact> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [CONTACT_KEY]));
  return readContact(row?.value);
}
