"use client";

import { useActionState, useState } from "react";
import { renamePosition } from "@/app/actions";

/** A position's name, with a Rename button that turns it into a small form. */
export function RenamePosition({ id, name }: { id: number; name: string }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(async (prev: { error?: string; ok?: string } | null, form: FormData) => {
    const result = await renamePosition(prev, form);
    if (result.ok) setEditing(false);
    return result;
  }, null);

  if (!editing)
    return (
      <div className="flex items-center gap-2">
        <span className="font-medium">{name}</span>
        <button type="button" onClick={() => setEditing(true)} className="text-xs text-slate-500 hover:text-brand hover:underline">
          Rename
        </button>
      </div>
    );
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input
        name="name"
        required
        maxLength={60}
        defaultValue={name}
        autoFocus
        className="input min-w-0 flex-1 py-1"
        aria-label={`New name for ${name}`}
      />
      <button className="btn-primary py-1" disabled={pending}>
        Save
      </button>
      <button type="button" className="btn-secondary py-1" onClick={() => setEditing(false)}>
        Cancel
      </button>
      {state?.error && (
        <p className="w-full text-xs text-red-700" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
