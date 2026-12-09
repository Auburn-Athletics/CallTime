"use client";

import { useActionState, useState } from "react";
import { Brand } from "@/components/nav";
import { normalizeHex, textOn } from "@/lib/colors";
import {
  removeBackground,
  removeLogo,
  saveBackground,
  saveDepartmentName,
  saveLogo,
  saveNavColor,
  saveSupportContact,
  saveTopColor,
} from "./branding-actions";

function Message({ state }: { state: { error?: string; ok?: string } | null }) {
  if (state?.error)
    return (
      <p className="text-sm text-red-700" role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className="text-sm text-emerald-700" role="status">
        {state.ok}
      </p>
    );
  return null;
}

/** A small copy of the sidebar in the picked color. */
function Preview({ color, logoUrl }: { color: string; logoUrl: string | null }) {
  const text = textOn(color);
  return (
    <div className="w-full max-w-56 rounded-xl p-3 shadow-inner" style={{ background: color, color: text }} aria-label="Preview">
      <div className="mb-3 flex justify-center px-2 text-center text-sm font-semibold">
        <Brand logoUrl={logoUrl} className="max-h-8" />
      </div>
      <div className="nav-item-active rounded-md px-2 py-1.5 text-xs font-medium">Schedule</div>
      <div className="rounded-md px-2 py-1.5 text-xs font-medium opacity-75">Staff</div>
      <div className="rounded-md px-2 py-1.5 text-xs font-medium opacity-75">Payroll</div>
    </div>
  );
}

/** A small copy of the top bar in the picked color. */
function TopPreview({ color, initials }: { color: string | null; initials: string }) {
  return (
    <div className="w-full max-w-56 overflow-hidden rounded-xl border border-slate-200 bg-slate-50" aria-label="Preview">
      <div
        className={`flex items-center justify-end px-3 py-2 ${color ? "" : "border-b border-slate-200"}`}
        style={color ? { background: color, color: textOn(color) } : undefined}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-700">
          {initials}
        </span>
      </div>
      <div className="space-y-1.5 p-3">
        <div className="h-2.5 w-20 rounded bg-slate-300" />
        <div className="h-2 w-28 rounded bg-slate-200" />
        <div className="h-2 w-24 rounded bg-slate-200" />
      </div>
    </div>
  );
}

/** Admin settings › Customization › Department Name. */
export function DepartmentNameForm({ current }: { current: string | null }) {
  const [state, action, saving] = useActionState(saveDepartmentName, null);
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-0 flex-1 text-sm sm:max-w-md">
          <span className="label">Department name</span>
          <input name="name" defaultValue={current ?? ""} maxLength={60} className="input w-full" placeholder="Sports Video Production" />
        </label>
        <button className="btn-primary" disabled={saving}>
          {saving ? "Saving…" : "Save Name"}
        </button>
      </div>
      <Message state={state} />
    </form>
  );
}

/**
 * Preset swatches plus a hex code box; the preview follows either. "nav" is the
 * tab bars; "top" is the optional secondary color for the bar across the top,
 * which can also be removed.
 */
export function ColorForm({
  kind = "nav",
  current,
  choices,
  logoUrl,
  initials = "",
}: {
  kind?: "nav" | "top";
  current: string | null;
  choices: { name: string; hex: string }[];
  logoUrl: string | null;
  initials?: string;
}) {
  const [state, action, saving] = useActionState(kind === "nav" ? saveNavColor : saveTopColor, null);
  const [typed, setTyped] = useState((current ?? "").toUpperCase());
  const color = normalizeHex(typed);
  return (
    <form action={action} className="flex flex-col gap-5 sm:flex-row">
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Colors">
          {choices.map((c) => (
            <button
              key={c.hex}
              type="button"
              role="radio"
              aria-checked={color === c.hex}
              title={c.name}
              onClick={() => setTyped(c.hex.toUpperCase())}
              className={`flex flex-col items-center gap-1 rounded-lg p-1 text-[11px] text-slate-600 ${color === c.hex ? "ring-2 ring-slate-900" : "hover:bg-slate-50"}`}
            >
              <span className="h-9 w-9 rounded-md border border-black/10" style={{ background: c.hex }} />
              {c.name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm">
            <span className="label">Hex code</span>
            <span className="flex items-center gap-2">
              <input
                name="color"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                className="input w-32 font-mono uppercase"
                placeholder="#13294B"
                maxLength={7}
                spellCheck={false}
                aria-invalid={!color && !!typed}
              />
              <input
                type="color"
                value={color ?? "#000000"}
                onChange={(e) => setTyped(e.target.value.toUpperCase())}
                className="h-10 w-12 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
                aria-label="Pick any color"
              />
            </span>
          </label>
          <button className="btn-primary" disabled={saving || !color}>
            {saving ? "Saving…" : "Save color"}
          </button>
          {kind === "top" && current && (
            <button name="clear" value="1" className="btn-secondary" disabled={saving}>
              Remove
            </button>
          )}
        </div>
        {!color && typed && <p className="text-sm text-amber-700">Type 6 hex digits, like #13294B.</p>}
        <Message state={state} />
      </div>
      {kind === "nav" ? <Preview color={color ?? current ?? "#13294b"} logoUrl={logoUrl} /> : <TopPreview color={color} initials={initials} />}
    </form>
  );
}

export function LogoForm({ logoUrl, navColor, navText }: { logoUrl: string | null; navColor: string; navText: string }) {
  const [state, action, saving] = useActionState(saveLogo, null);
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <div
        className="flex h-20 w-56 shrink-0 items-center justify-center rounded-xl px-4 text-center text-lg font-semibold"
        style={{ background: navColor, color: navText }}
      >
        <Brand logoUrl={logoUrl} className="max-h-14" />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <form action={action} className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            name="logo"
            accept="image/svg+xml,image/png,image/jpeg,image/webp,image/gif,.svg,.eps"
            required
            className="max-w-full text-sm"
            aria-label="Logo image"
          />
          <button className="btn-primary" disabled={saving}>
            {saving ? "Uploading…" : logoUrl ? "Replace logo" : "Upload logo"}
          </button>
        </form>
        {logoUrl && (
          <form action={removeLogo}>
            <button className="text-sm font-medium text-red-700 hover:underline">Remove Logo</button>
          </form>
        )}
        <Message state={state} />
      </div>
    </div>
  );
}

/** Customization › Background Image: upload or replace the picture behind every page, or remove it. */
export function BackgroundForm({ url }: { url: string | null }) {
  const [state, action, saving] = useActionState(saveBackground, null);
  return (
    <div className="min-w-0 flex-1 space-y-3">
      <form action={action} className="flex flex-wrap items-center gap-3">
        <input
          type="file"
          name="background"
          accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
          required
          className="max-w-full text-sm"
          aria-label="Background image"
        />
        <button className="btn-primary" disabled={saving}>
          {saving ? "Uploading…" : url ? "Replace Image" : "Upload Image"}
        </button>
      </form>
      {url && (
        <form action={removeBackground}>
          <button className="text-sm font-medium text-red-700 hover:underline">Remove Image</button>
        </form>
      )}
      <Message state={state} />
    </div>
  );
}

/** Admin settings › Customization › Contact and Help. */
export function SupportContactForm({
  name,
  email,
  phone,
  links,
  saved,
}: {
  name: string;
  email: string;
  phone: string;
  links: { label: string; url: string }[];
  saved: boolean;
}) {
  const [state, action, saving] = useActionState(saveSupportContact, null);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="label">Contact name or office</span>
          <input name="name" defaultValue={saved ? name : ""} maxLength={80} className="input w-full" placeholder="Athletics Media Support" />
        </label>
        <label className="block text-sm">
          <span className="label">Contact email</span>
          <input name="email" type="email" defaultValue={saved ? email : ""} maxLength={120} className="input w-full" placeholder="help@auburn.edu" />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="label">Phone or office hours (optional)</span>
          <input name="phone" defaultValue={phone} maxLength={60} className="input w-full" placeholder="334-555-0100, weekdays 8 to 5" />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="label">Help links (one per line, up to 6)</span>
          <textarea
            name="links"
            rows={4}
            defaultValue={links.map((l) => `${l.label} | ${l.url}`).join("\n")}
            className="input w-full font-mono text-xs"
            placeholder="Crew Handbook | https://example.edu/handbook"
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={saving}>
          {saving ? "Saving…" : "Save Contact"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}
