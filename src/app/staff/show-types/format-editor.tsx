"use client";

import { useActionState, useState } from "react";
import { MAX_FORMATS, FORMAT_NAME_MAX, type ShowFormat } from "@/lib/show-formats";
import { saveShowFormats } from "./format-actions";

type Pos = { id: number; name: string };

/**
 * Show Formats on one show type (Jake, 2026-11-26): smaller named crews, such as PCR-C on digital baseball and
 * softball (Director, 2 Cameras, EIC, Bug Op). Each lists exactly its positions and how many of each, and can be
 * limited to some of the show type's sports. New Game offers them next to the usual crew.
 */
export function FormatEditor({
  showTypeId,
  showTypeName,
  start,
  sports,
  positions,
}: {
  showTypeId: number;
  showTypeName: string;
  start: ShowFormat[];
  /** The show type's sports, by name. */
  sports: string[];
  positions: Pos[];
}) {
  const [state, action, pending] = useActionState(saveShowFormats, null);
  const [formats, setFormats] = useState<ShowFormat[]>(() =>
    start.map((f) => ({ ...f, sports: [...f.sports], positions: f.positions.map((p) => ({ ...p })) })),
  );
  const [open, setOpen] = useState(start.length > 0);
  const edit = (i: number, change: (f: ShowFormat) => ShowFormat) => setFormats((fs) => fs.map((f, j) => (j === i ? change(f) : f)));

  if (!open)
    return (
      <div className="text-sm">
        <p className="mb-2 text-xs text-slate-500">
          Add a format when some {showTypeName} games use a smaller crew, like PCR-C. New Game offers it next to the usual crew and checks just its
          positions.
        </p>
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setFormats([{ name: "", sports: [], positions: [] }]);
          }}
          className="font-medium text-brand hover:underline"
        >
          + Add Show Format
        </button>
      </div>
    );
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="showTypeId" value={showTypeId} />
      <input type="hidden" name="count" value={formats.length} />
      <p className="text-xs text-slate-500">
        Each format is exactly the positions checked, with how many of each. Pick sports to offer it only on those games
        {sports.length ? "" : `; ${showTypeName} has no sports, so New Game offers its formats on every game`}.
      </p>
      {formats.map((f, i) => {
        const n = i + 1;
        // Sports saved before that the show type no longer has stay listed, so saving doesn't quietly drop them.
        const sportChoices = [...sports, ...f.sports.filter((s) => !sports.some((x) => x.toLowerCase() === s.toLowerCase()))];
        return (
          <fieldset key={i} className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 flex flex-wrap items-end gap-3">
              <label className="text-sm">
                <span className="label">Format name</span>
                <input
                  name={`name-${n}`}
                  required
                  maxLength={FORMAT_NAME_MAX}
                  value={f.name}
                  placeholder="PCR-C"
                  onChange={(e) => edit(i, (x) => ({ ...x, name: e.target.value }))}
                  className="input w-40"
                />
              </label>
              <button
                type="button"
                onClick={() => setFormats((fs) => fs.filter((_, j) => j !== i))}
                className="pb-2 text-sm font-medium text-slate-500 hover:text-red-700"
              >
                Remove
              </button>
            </div>
            {sportChoices.length > 0 ? (
              <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="text-slate-600">Only for</span>
                {sportChoices.map((s) => (
                  <label key={s} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      name={`sport-${n}`}
                      value={s}
                      checked={f.sports.some((x) => x.toLowerCase() === s.toLowerCase())}
                      onChange={(e) =>
                        edit(i, (x) => ({
                          ...x,
                          sports: e.target.checked ? [...x.sports, s] : x.sports.filter((y) => y.toLowerCase() !== s.toLowerCase()),
                        }))
                      }
                      className="h-4 w-4 accent-brand"
                    />
                    {s}
                  </label>
                ))}
                <span className="text-xs text-slate-500">(none checked: every game)</span>
              </div>
            ) : null}
            <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {positions.map((p) => {
                const on = f.positions.find((x) => x.positionId === p.id);
                return (
                  <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
                    <label className="flex flex-1 items-center gap-2">
                      <input
                        type="checkbox"
                        name={`pos-${n}-${p.id}`}
                        checked={!!on}
                        onChange={(e) =>
                          edit(i, (x) => ({
                            ...x,
                            positions: e.target.checked
                              ? [...x.positions, { positionId: p.id, count: 1 }]
                              : x.positions.filter((y) => y.positionId !== p.id),
                          }))
                        }
                        className="h-4 w-4 accent-brand"
                      />
                      {p.name}
                    </label>
                    {on && (
                      <input
                        type="number"
                        name={`num-${n}-${p.id}`}
                        min={1}
                        max={30}
                        value={on.count}
                        onChange={(e) =>
                          edit(i, (x) => ({
                            ...x,
                            positions: x.positions.map((y) => (y.positionId === p.id ? { ...y, count: Number(e.target.value) || 1 } : y)),
                          }))
                        }
                        className="w-14 rounded-md border border-slate-300 bg-white px-1 py-0.5 text-right text-sm"
                        aria-label={`How many ${p.name} in ${f.name || `format ${n}`}`}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        {formats.length < MAX_FORMATS && (
          <button
            type="button"
            onClick={() => setFormats((fs) => [...fs, { name: "", sports: [], positions: [] }])}
            className="text-sm font-medium text-brand hover:underline"
          >
            + Add Format
          </button>
        )}
        <button className="btn-primary btn-sm" disabled={pending}>
          {pending ? "Saving…" : formats.length ? "Save Formats" : "Turn Off Formats"}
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
