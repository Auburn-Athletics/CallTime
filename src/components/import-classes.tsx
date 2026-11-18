"use client";

import { useActionState, useState } from "react";
import { importClasses } from "@/app/actions";

/**
 * Import Classes on the Availability tab (Jake, 2026-11-17): pick a calendar file and each weekly class becomes a
 * repeating "not available" time through the end of the semester. `token` is for the My schedule link.
 */
export function ImportClasses({ personId, token, prompt }: { personId: number; token?: string; prompt?: boolean }) {
  const [state, action, pending] = useActionState(importClasses, null);
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-slate-100 p-4 text-sm">
      {prompt && !open && !state?.ok && (
        <p className="mb-3 text-slate-600">New semester? Bring in your class schedule so you aren&rsquo;t picked for a shift during class.</p>
      )}
      <button type="button" className="btn-secondary" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Import Classes
      </button>
      {open && (
        <form action={action} className="mt-3 space-y-3">
          {token ? <input type="hidden" name="token" value={token} /> : <input type="hidden" name="personId" value={personId} />}
          <ul className="list-disc space-y-1 pl-5 text-slate-600">
            <li>
              <strong>Outlook:</strong> open your class calendar, then Share or Publish it and download the .ics file.
            </li>
            <li>
              <strong>Google Calendar:</strong> Settings › Import &amp; export › Export.
            </li>
            <li>
              <strong>Canvas:</strong> Calendar › Calendar Feed, then save the file it links to.
            </li>
          </ul>
          <p className="text-slate-500">
            Only classes that repeat every week come in, and each one stops at the end of the class or the semester. Exams and one-off events are left
            out.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              name="calendar"
              accept=".ics,text/calendar"
              required
              aria-label="Calendar file"
              className="max-w-full text-sm file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5"
            />
            <button className="btn-primary" disabled={pending}>
              {pending ? "Importing…" : "Import"}
            </button>
          </div>
        </form>
      )}
      {state?.error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-red-800" role="alert">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800" role="status">
          {state.ok}
        </p>
      )}
    </div>
  );
}
