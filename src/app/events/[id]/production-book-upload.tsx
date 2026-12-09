"use client";

import { useState, useTransition } from "react";
import { removeProductionBook, uploadProductionBook, type BookResult } from "@/app/admin/production-book-actions";
import { ConfirmButton } from "@/components/confirm-button";

/**
 * Production Book for This Game (Jake, 2026-12-09): upload the game's tech book (.xlsx). Crew get Show at a Glance on
 * their shifts. A book for a different opponent asks before it's attached.
 */
export function ProductionBookUpload({
  eventId,
  saved,
}: {
  eventId: number;
  saved: { awayTeam: string; sourceName: string; uploaded: string; cameras: number; replay: number } | null;
}) {
  const [state, setState] = useState<BookResult>(null);
  const [pending, start] = useTransition();
  // Sent by hand (not as a form action) so the chosen file is still there when "Attach Anyway" is pressed.
  const send = (form: HTMLFormElement, force: boolean) => {
    const data = new FormData(form);
    if (force) data.set("force", "1");
    start(async () => {
      setState(await uploadProductionBook(null, data).catch(() => ({ error: "Couldn't upload. Check your connection and try again." })));
    });
  };
  return (
    <div className="space-y-3">
      {saved && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-200 ring-inset">
          <p>
            <span className="font-medium">{saved.sourceName || "A production book"}</span> is attached (Away Team {saved.awayTeam}, {saved.cameras}{" "}
            crew cameras, {saved.replay} replay lines, added {saved.uploaded}).
          </p>
          <form action={removeProductionBook}>
            <input type="hidden" name="eventId" value={eventId} />
            <ConfirmButton message="Remove this production book? Crew stop seeing Show at a Glance for this game." className="btn-danger btn-sm">
              Remove
            </ConfirmButton>
          </form>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(e.currentTarget, false);
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <input type="hidden" name="eventId" value={eventId} />
        <label className="block min-w-0 flex-1">
          <span className="label">{saved ? "Replace the Production Book (.xlsx)" : "Production Book (.xlsx)"}</span>
          <input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="input" />
        </label>
        <button className="btn-primary" disabled={pending}>
          {pending ? "Reading…" : saved ? "Replace Book" : "Add Book"}
        </button>
        {state?.warn && (
          <div className="w-full rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200 ring-inset" role="alert">
            <p>{state.warn} Is this the right book?</p>
            <button type="button" onClick={(e) => send(e.currentTarget.form!, true)} className="btn-secondary btn-sm mt-2" disabled={pending}>
              Attach Anyway
            </button>
          </div>
        )}
      </form>
      {state?.error && (
        <p className="text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      {state?.ok && <p className="text-sm text-emerald-700">{state.ok}</p>}
    </div>
  );
}
