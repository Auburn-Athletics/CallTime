"use client";

import { useActionState } from "react";
import { saveGameShiftDetails } from "@/app/admin/shift-details-actions";
import type { GameShiftDetails, ShiftDetails } from "@/lib/shift-details";

/**
 * The game page's Shift Details for This Game (Jake, 2026-11-01): what's typed here replaces the
 * template for this game only; a blank box keeps the template's (shown in grey).
 */
export function GameShiftDetailsForm({
  eventId,
  saved,
  template,
}: {
  eventId: number;
  saved: GameShiftDetails | null;
  template: ShiftDetails | null;
}) {
  const [state, action, pending] = useActionState(saveGameShiftDetails, null);
  const from = (v: string | undefined, fallback: string) => (v ? `Template: ${v}` : fallback);
  const passName = template?.pass === "yes" ? "Yes, a pass is required" : template?.pass === "no" ? "No pass needed" : "Not set";
  // Keyed on what's saved, so the boxes show it after saving (React resets forms).
  return (
    <form key={JSON.stringify(saved)} action={action} className="space-y-3">
      <input type="hidden" name="eventId" value={eventId} />
      <label className="block">
        <span className="label">Where to Start</span>
        <textarea
          name="startAt"
          rows={2}
          maxLength={300}
          defaultValue={saved?.startAt ?? ""}
          placeholder={from(template?.startAt, "e.g. Production truck in Lot B")}
          className="input"
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Pass Required</span>
          <select name="pass" defaultValue={saved?.pass ?? ""} className="input">
            <option value="">Use the template ({passName})</option>
            <option value="yes">Yes, a pass is required</option>
            <option value="no">No pass needed</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Pass Details</span>
          <input
            name="passNote"
            maxLength={300}
            defaultValue={saved?.passNote ?? ""}
            placeholder={from(template?.passNote, "Shown only when a pass is required")}
            className="input"
          />
        </label>
      </div>
      <label className="block">
        <span className="label">Dress Code</span>
        <textarea
          name="dressCode"
          rows={2}
          maxLength={300}
          defaultValue={saved?.dressCode ?? ""}
          placeholder={from(template?.dressCode, "e.g. Navy department polo")}
          className="input"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save for This Game"}
        </button>
        {saved && (
          <button name="clear" value="1" className="btn-secondary" disabled={pending}>
            Use the Templates
          </button>
        )}
        {state?.ok ? (
          <span className="text-sm text-emerald-700" role="status">
            {state.ok}
          </span>
        ) : state?.error ? (
          <span className="text-sm text-red-700" role="alert">
            {state.error}
          </span>
        ) : null}
      </div>
    </form>
  );
}
