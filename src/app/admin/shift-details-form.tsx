"use client";

import { useActionState } from "react";
import { saveShiftDetails } from "./shift-details-actions";
import type { ShiftDetailTemplate } from "@/lib/shift-details";

/** One Shift Details template (Jake, 2026-10-30): a new one when `template` is left out. */
export function ShiftDetailsForm({
  showTypeId,
  showTypeName,
  sports,
  template,
}: {
  showTypeId: number;
  showTypeName: string;
  sports: string[];
  template?: ShiftDetailTemplate;
}) {
  const [state, action, pending] = useActionState(saveShiftDetails, null);
  const list = `sports-${showTypeId}-${template?.id ?? "new"}`;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="showTypeId" value={showTypeId} />
      {template && <input type="hidden" name="id" value={template.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Sport</span>
          <input
            name="sport"
            list={list}
            maxLength={40}
            defaultValue={template?.sport ?? ""}
            placeholder={`Blank for every ${showTypeName} game`}
            className="input"
          />
          <span className="mt-1 block text-xs text-slate-500">
            Pick from the list or type any sport. It matches the game&apos;s Sport, or its title.
          </span>
          <datalist id={list}>
            {sports.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label className="block">
          <span className="label">Pass Required</span>
          <select name="pass" defaultValue={template?.pass ?? ""} className="input">
            <option value="">Not set</option>
            <option value="yes">Yes, a pass is required</option>
            <option value="no">No pass needed</option>
          </select>
        </label>
      </div>
      <label className="block">
        <span className="label">Where to Start</span>
        <textarea
          name="startAt"
          rows={2}
          maxLength={300}
          defaultValue={template?.startAt ?? ""}
          placeholder="e.g. Production truck in Lot B, then check in with the producer"
          className="input"
        />
      </label>
      <label className="block">
        <span className="label">Pass Details</span>
        <input
          name="passNote"
          maxLength={300}
          defaultValue={template?.passNote ?? ""}
          placeholder="Shown only when a pass is required. e.g. Pick up your credential at the media gate"
          className="input"
        />
      </label>
      <label className="block">
        <span className="label">Dress Code</span>
        <textarea
          name="dressCode"
          rows={2}
          maxLength={300}
          defaultValue={template?.dressCode ?? ""}
          placeholder="e.g. Navy department polo, khakis, closed-toe shoes"
          className="input"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : template ? "Save" : "Add Shift Details"}
        </button>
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
