"use client";

import { useActionState, useState } from "react";
import { renameShowType } from "@/app/actions";
import { payBasis, RATE_KIND_LABEL } from "@/lib/pay";

/** Renames a show type. Pay follows the name (linear, football, videoboard), so a change of pay is called out before saving. */
export function RenameShowType({ id, name }: { id: number; name: string }) {
  const [state, action, pending] = useActionState(renameShowType, null);
  const [value, setValue] = useState(name);
  const before = payBasis(name);
  const after = payBasis(value.trim() || name);
  return (
    <form action={action} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input
        name="name"
        required
        maxLength={60}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="input max-w-xs min-w-0 flex-1 py-1.5 text-sm"
        aria-label={`Rename ${name}`}
      />
      <button className="btn-secondary px-3 py-1.5 text-sm" disabled={pending || value.trim() === name}>
        {pending ? "Saving…" : "Rename"}
      </button>
      {state?.error ? (
        <span className="text-xs text-red-700" role="alert">
          {state.error}
        </span>
      ) : state?.ok ? (
        <span className="text-xs text-emerald-700" role="status">
          {state.ok}
        </span>
      ) : null}
      {before !== after && (
        <span className="basis-full text-xs text-amber-700">
          Heads up: this name pays the {RATE_KIND_LABEL[after]} rate instead of the {RATE_KIND_LABEL[before]} rate.
        </span>
      )}
    </form>
  );
}
