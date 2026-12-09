"use server";

// Admin settings › Customization: the department name, colors, logo and background (split from actions.ts, security review 2026-11-18).

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/permissions";
import { normalizeHex } from "@/lib/colors";
import { setSettings } from "@/lib/settings";
import { CONTACT_KEY, isEmail, MAX_HELP_LINKS, parseLinks } from "@/lib/contact";

type Result = { error?: string; ok?: string } | null;

/** The color of the tab bars: a preset or a typed hex code. */
/** The department's name, shown with the logo and on the sign-in page. Empty clears it. */
export async function saveDepartmentName(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const name = String(form.get("name") ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (name.length > 60) return { error: "Keep the department name to 60 characters or fewer." };
  await setSettings({ departmentName: name || null });
  await audit("settings.department_name", name ? `Named the department ${name}.` : "Removed the department name.");
  revalidatePath("/", "layout");
  return { ok: name ? `Saved. Your department is now ${name}.` : "Removed. CallTime shows its own name instead." };
}

export async function saveNavColor(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const hex = normalizeHex(String(form.get("color") ?? ""));
  if (!hex) return { error: "Enter a hex color like #13294B." };
  await setSettings({ navColor: hex });
  revalidatePath("/", "layout");
  return { ok: `Saved. The tab bars are now ${hex.toUpperCase()}.` };
}

/** The secondary color: the bar across the top of every page. An empty color removes it. */
export async function saveTopColor(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const raw = String(form.get("color") ?? "").trim();
  if (!raw || form.get("clear") === "1") {
    await setSettings({ topColor: null });
    revalidatePath("/", "layout");
    return { ok: "Removed. The top of each page is plain again." };
  }
  const hex = normalizeHex(raw);
  if (!hex) return { error: "Enter a hex color like #DD550C." };
  await setSettings({ topColor: hex });
  revalidatePath("/", "layout");
  return { ok: `Saved. The top bar is now ${hex.toUpperCase()}.` };
}

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/** The department logo shown top left. */
export async function saveLogo(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const file = form.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a logo image." };
  // Browsers can't draw EPS, and converting it needs Ghostscript, so point to SVG, which is vector like EPS.
  if (/\.eps$/i.test(file.name) || /postscript|eps/i.test(file.type)) {
    return {
      error:
        "Web browsers can't show EPS files. Save the logo as SVG (keeps it sharp at any size) or PNG and upload that. In Illustrator: File › Export › Export As.",
    };
  }
  if (!LOGO_TYPES.includes(file.type)) return { error: "Logos must be SVG, PNG, JPEG, WebP, or GIF." };
  if (file.size > MAX_LOGO_BYTES) return { error: "Logos must be under 2 MB." };
  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  await setSettings({ logo: data, logoType: file.type, logoVersion: String(Date.now()) });
  revalidatePath("/", "layout");
  return { ok: "Logo saved." };
}

export async function removeLogo(): Promise<void> {
  await requireRole("admin");
  await setSettings({ logo: null, logoType: null, logoVersion: null });
  revalidatePath("/", "layout");
}

const BACKGROUND_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];
const MAX_BACKGROUND_BYTES = 5 * 1024 * 1024;

/** The picture or logo behind every signed-in page (Customization › Background Image). */
export async function saveBackground(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const file = form.get("background");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a picture." };
  if (!BACKGROUND_TYPES.includes(file.type)) return { error: "Pictures must be JPEG, PNG, WebP, GIF, or SVG." };
  if (file.size > MAX_BACKGROUND_BYTES) return { error: "Pictures must be under 5 MB." };
  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  await setSettings({ bg: data, bgType: file.type, bgVersion: String(Date.now()) });
  await audit("settings.background", "Changed the background image.");
  revalidatePath("/", "layout");
  return { ok: "Background saved." };
}

/** Fading on or off, and whether the picture fills the page or sits in the middle. */
export async function saveBackgroundLook(form: FormData) {
  await requireRole("admin");
  if (form.get("look") === "fade") await setSettings({ bgFade: form.get("on") === "1" ? null : "off" });
  if (form.has("fit")) await setSettings({ bgFit: form.get("fit") === "center" ? "center" : null });
  revalidatePath("/", "layout");
}

export async function removeBackground(): Promise<void> {
  await requireRole("admin");
  await setSettings({ bg: null, bgType: null, bgVersion: null });
  await audit("settings.background", "Removed the background image.");
  revalidatePath("/", "layout");
}

/** Admin settings › Customization › Contact and Help: who questions go to, and the department's own help links. */
export async function saveSupportContact(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const clean = (k: string, max: number) =>
    String(form.get(k) ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max);
  const name = clean("name", 80);
  const email = clean("email", 120);
  const phone = clean("phone", 60);
  if (email && !isEmail(email)) return { error: "Enter a full email address, like help@auburn.edu." };
  const parsed = parseLinks(String(form.get("links") ?? ""));
  if ("badLine" in parsed)
    return {
      error: `Line ${parsed.badLine} of the links isn't right. Use one per line like: Crew Handbook | https://example.edu/handbook (https only, up to ${MAX_HELP_LINKS}).`,
    };
  if (!name && !email && !phone && !parsed.links.length) {
    await setSettings({ [CONTACT_KEY]: null });
    await audit("settings.contact", "Cleared the support contact and help links.");
    revalidatePath("/", "layout");
    return { ok: "Cleared. The policy pages use CallTime's own contact again." };
  }
  await setSettings({ [CONTACT_KEY]: JSON.stringify({ name, email, phone, links: parsed.links }) });
  await audit(
    "settings.contact",
    `Saved the support contact${parsed.links.length ? ` and ${parsed.links.length} help link${parsed.links.length === 1 ? "" : "s"}` : ""}.`,
  );
  revalidatePath("/", "layout");
  return { ok: "Saved. The policy pages, the Status page and Help show it." };
}
