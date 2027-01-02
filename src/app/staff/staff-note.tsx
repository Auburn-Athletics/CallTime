"use client";

import { useActionState, useState } from "react";
import { saveStaffNote } from "@/app/actions";

/** Longest note, in characters (same as MAX_STAFF_NOTE on the server). */
const MAX = 2000;

/**
 * Private staff notes (Jake, 2026-11-20): a box to type notes about someone and a Save button beside it, on Staff ›
 * Employees and on their profile. Only schedulers and administrators get this; employees never see the notes.
 */
export function StaffNoteBox({
  personId,
  name,
  body,
  rows = 2,
  className = "",
}: {
  personId: number;
  name: string;
  body: string;
  rows?: number;
  className?: string;
}) {
  const [state, action, pending] = useActionState(saveStaffNote, null);
  const [text, setText] = useState(body);
  // What's on the server now: what was last saved here, else what the page came with.
  const saved = state?.body ?? body;
  const changed = text.trim() !== saved;
  return (
    <form action={action} className={`relative z-10 ${className}`}>
      <input type="hidden" name="personId" value={personId} />
      <div className="flex items-start gap-2">
        <textarea
          name="body"
          style={{ resize: "none" }}
          rows={rows}
          maxLength={MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={`Notes for ${name}`}
          placeholder="Add notes"
          className="input min-w-0 flex-1 resize-y text-sm"
        />
        {/* Save only shows once the note has changed, so a list of people isn't a column of idle buttons. */}
        {(changed || pending) && (
          <button type="submit" className="btn-secondary btn-sm shrink-0" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
        )}
      </div>
      {!pending && !changed && state?.ok ? (
        <p className="mt-1 text-xs text-emerald-700" role="status">
          {state.ok}
        </p>
      ) : !pending && state?.error ? (
        <p className="mt-1 text-xs text-red-700" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
