"use client";

import { useRef, useState, useTransition } from "react";
import { saveNotifyTemplate, sendNotifyTemplatePreview } from "./actions";
import type { NotifyEvent } from "@/db/schema";
import { EVENTS } from "@/lib/notify-options";
import {
  emailHtml,
  fillTemplate,
  PLACEHOLDERS,
  pushText,
  sampleData,
  STARTER_TEMPLATES,
  type Template,
  type Templates,
} from "@/lib/notify-templates";
import { XIcon } from "@/components/ui";

type Field = keyof Template;

const FIELDS: { id: Field; label: string; rows?: number }[] = [
  { id: "subject", label: "Email subject" },
  { id: "body", label: "Email message", rows: 11 },
  { id: "pushTitle", label: "Push title" },
  { id: "pushBody", label: "Push message", rows: 3 },
];

const same = (a: Template, b: Template) => FIELDS.every((f) => a[f.id] === b[f.id]);

/**
 * Admin settings › Notifications › Message Templates (Jake, 2026-10-20): the
 * wording of each alert's email and push, with {placeholders} filled in per
 * person and a live preview.
 */
export function NotifyTemplates({ templates }: { templates: Templates }) {
  const [editing, setEditing] = useState<NotifyEvent | null>(null);
  const [round, setRound] = useState(0);
  return (
    <>
      <ul className="divide-y divide-slate-100">
        {EVENTS.map((e) => {
          const t = templates[e.id];
          return (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3">
              <div className="min-w-0">
                <p className="font-medium">
                  {e.label}
                  {e.adminOnly && (
                    <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200 ring-inset">
                      Administrators
                    </span>
                  )}
                  {!same(t, STARTER_TEMPLATES[e.id]) && (
                    <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800 ring-1 ring-sky-200 ring-inset">
                      Customized
                    </span>
                  )}
                </p>
                <p className="truncate text-sm text-slate-500">Subject: {t.subject}</p>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setEditing(e.id);
                  setRound((r) => r + 1);
                }}
              >
                Edit
              </button>
            </li>
          );
        })}
      </ul>
      {editing && <TemplateDialog key={round} event={editing} saved={templates[editing]} onClose={() => setEditing(null)} />}
    </>
  );
}

function TemplateDialog({ event, saved, onClose }: { event: NotifyEvent; saved: Template; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const fields = useRef<Partial<Record<Field, HTMLInputElement | HTMLTextAreaElement | null>>>({});
  const [draft, setDraft] = useState<Template>(saved);
  const [focus, setFocus] = useState<Field>("body");
  const [message, setMessage] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const label = EVENTS.find((e) => e.id === event)!.label;
  const sample = { ...sampleData(), title: event === "clockout" ? "You're still clocked in" : sampleData().title };
  const fill = (text: string) => fillTemplate(text, sample);

  const insert = (key: string) => {
    const el = fields.current[focus];
    const token = `{${key}}`;
    const value = draft[focus];
    const [a, b] = el ? [el.selectionStart ?? value.length, el.selectionEnd ?? value.length] : [value.length, value.length];
    setDraft({ ...draft, [focus]: value.slice(0, a) + token + value.slice(b) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(a + token.length, a + token.length);
    });
  };
  const run = (fn: () => Promise<{ ok?: string; error?: string } | null>, close = false) =>
    start(async () => {
      const r = await fn();
      setMessage(r);
      if (close && r?.ok) dialog.current?.close();
    });

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog
    <dialog
      ref={(el) => {
        dialog.current = el;
        if (el && !el.open) el.showModal();
      }}
      aria-label={`Edit ${label}`}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      className="m-auto w-[min(64rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
    >
      <div className="flex max-h-[92vh] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 sm:px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold">{label}</h2>
            <p className="text-sm text-slate-500">What employees get by email and push for this alert.</p>
          </div>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <XIcon />
          </button>
        </div>
        <div className="grid flex-1 gap-6 overflow-y-auto p-4 sm:p-6 lg:grid-cols-2">
          <div className="space-y-3">
            <div>
              <p className="label">Insert</p>
              <div className="flex flex-wrap gap-2">
                {PLACEHOLDERS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insert(p.key)}
                    className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200"
                    title={`Adds {${p.key}}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Goes where your cursor is. Write a link as [Words to Click]({"{link}"}). Shifts are listed one under another, like your old Humanity
                emails.
              </p>
            </div>
            {FIELDS.map((f) => (
              <label key={f.id} className="block text-sm">
                <span className="label">{f.label}</span>
                {f.rows ? (
                  <textarea
                    ref={(el) => {
                      fields.current[f.id] = el;
                    }}
                    rows={f.rows}
                    className="input font-mono text-sm"
                    value={draft[f.id]}
                    onFocus={() => setFocus(f.id)}
                    onChange={(e) => setDraft({ ...draft, [f.id]: e.target.value })}
                  />
                ) : (
                  <input
                    ref={(el) => {
                      fields.current[f.id] = el;
                    }}
                    className="input"
                    value={draft[f.id]}
                    onFocus={() => setFocus(f.id)}
                    onChange={(e) => setDraft({ ...draft, [f.id]: e.target.value })}
                  />
                )}
              </label>
            ))}
          </div>
          <div className="space-y-4">
            <div>
              <p className="label">Email preview</p>
              <div className="rounded-xl border border-slate-200 bg-white">
                <p className="border-b border-slate-100 px-4 py-2 text-sm">
                  <span className="text-slate-500">Subject: </span>
                  <span className="font-medium">{pushText(fill(draft.subject)).split("\n")[0]}</span>
                </p>
                {/* emailHtml escapes everything typed; only its own links and line breaks are HTML. */}
                <div className="px-4 py-3" dangerouslySetInnerHTML={{ __html: emailHtml(fill(draft.body)) }} />
              </div>
            </div>
            <div>
              <p className="label">Push preview</p>
              <div className="flex gap-3 rounded-xl bg-slate-100 p-3 shadow-inner">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/apple-icon" alt="" className="h-9 w-9 shrink-0 rounded-lg" />
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">{pushText(fill(draft.pushTitle))}</p>
                  <p className="line-clamp-4 whitespace-pre-line text-slate-700">{pushText(fill(draft.pushBody))}</p>
                </div>
              </div>
              <p className="mt-1 text-xs text-slate-500">Phones cut long push messages short, so keep them brief.</p>
            </div>
            <p className="text-xs text-slate-500">The preview uses a made-up employee and shifts.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
          {message && (
            <p role="status" className={`mr-auto text-sm ${message.error ? "text-red-700" : "text-emerald-700"}`}>
              {message.error ?? message.ok}
            </p>
          )}
          <button
            type="button"
            className="btn-secondary"
            disabled={pending || same(draft, STARTER_TEMPLATES[event])}
            onClick={() => {
              setDraft(STARTER_TEMPLATES[event]);
              setMessage({ ok: "Starter wording is back in the boxes. Save to use it." });
            }}
          >
            Use Starter Wording
          </button>
          <button type="button" className="btn-secondary" disabled={pending} onClick={() => run(() => sendNotifyTemplatePreview(draft))}>
            Send Me a Preview
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={pending || same(draft, saved)}
            onClick={() => run(() => saveNotifyTemplate(event, draft), true)}
          >
            Save
          </button>
        </div>
      </div>
    </dialog>
  );
}
