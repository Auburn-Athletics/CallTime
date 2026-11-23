"use client";

import Link from "next/link";
import { startTransition, useActionState, useRef, useState } from "react";
import { HISTORY_FIELDS } from "@/lib/history-fields";
import { importWorkHistory, type HistoryImportResult } from "./actions";

const UPLOAD_LIMIT = 10 * 1024 * 1024; // the server takes Work History files up to 10 MB (./actions.ts)
const plural = (n: number, word: string, many = `${word}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? word : many}`;

type Person = { id: number; name: string };

/** Pick a Humanity export, check which columns are which and who each name is, then import. */
export function ImportHistoryForm({ people, preset }: { people: Person[]; preset: number | null }) {
  const [state, action, pending] = useActionState<HistoryImportResult, FormData>(importWorkHistory, null);
  const form = useRef<HTMLFormElement>(null);
  const [tooBig, setTooBig] = useState(false);
  // A new file starts over: its columns are found by name again.
  const [fresh, setFresh] = useState(true);
  const [personId, setPersonId] = useState(preset ? String(preset) : "");

  const send = async (confirm: boolean) => {
    if (!form.current) return;
    const data = new FormData(form.current);
    const file = data.get("file");
    // Excel can save a CSV with thousands of empty rows; drop them before sending.
    if (file instanceof File && file.name.toLowerCase().endsWith(".csv")) {
      const text = (await file.text())
        .split(/\r?\n/)
        .filter((line) => /[^\s,;"']/.test(line))
        .join("\n");
      data.set("file", new File([text], file.name, { type: "text/csv" }));
    }
    const size = (data.get("file") as File | null)?.size ?? 0;
    setTooBig(size > UPLOAD_LIMIT);
    if (size > UPLOAD_LIMIT) return;
    if (fresh) for (const k of [...data.keys()]) if (k === "mapped" || k.startsWith("map_") || k.startsWith("pick_")) data.delete(k);
    if (confirm) data.set("confirm", "1");
    setFresh(false);
    startTransition(() => action(data));
  };
  const checked = state && !state.done && state.columns.length > 0;
  const forOne = people.find((p) => String(p.id) === personId);

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        send(false);
      }}
      className="card space-y-4 p-5"
    >
      <label className="block text-sm">
        <span className="label">Whose Shifts Are in the File?</span>
        <select name="personId" className="input" value={personId} onChange={(e) => setPersonId(e.target.value)}>
          <option value="">Everyone in the file (matched by name, email or employee ID)</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              Only {p.name}
            </option>
          ))}
        </select>
        {forOne && (
          <span className="mt-1 block text-xs text-slate-500">
            Every row goes to {forOne.name}. If the file names employees, rows for anyone else are left out.
          </span>
        )}
      </label>
      <label className="block text-sm">
        <span className="label">File</span>
        <input
          type="file"
          name="file"
          required
          accept=".xlsx,.csv"
          onChange={() => setFresh(true)}
          className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:font-medium"
        />
        <span className="mt-1 block text-xs text-slate-500">Excel (.xlsx) or CSV, up to 10 MB and 50,000 rows.</span>
      </label>

      {tooBig && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">That file is over 10 MB. Split it by year and import each one.</p>}
      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
          {state.error}
        </p>
      )}

      {state && !state.done && state.columns.length > 0 && !fresh && (
        <fieldset key={`${state.file}|${state.columns.join("|")}`} className="space-y-2">
          <legend className="text-sm font-semibold">Which Column Is Which</legend>
          <input type="hidden" name="mapped" value="1" />
          <div className="grid gap-2 sm:grid-cols-2">
            {HISTORY_FIELDS.map((f) => (
              <label key={f.key} className="flex items-center gap-2 text-sm">
                <span className="w-28 shrink-0 text-slate-600">{f.label}</span>
                <select name={`map_${f.key}`} defaultValue={state.mapping[f.key] ?? ""} className="input py-1">
                  <option value="">Not in the file</option>
                  {state.columns.map((c, j) => (
                    <option key={j} value={j}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {state && !state.done && state.unmatched.length > 0 && !fresh && (
        <fieldset className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <legend className="px-1 text-sm font-semibold text-amber-900">Who Is This?</legend>
          <p className="text-xs text-amber-900">
            These names didn&apos;t match one employee. Pick who each one is, or leave them out, then Check Again. Someone who left before CallTime
            needs to be added to Staff first (you can disable their account right after).
          </p>
          <ul className="max-h-72 space-y-1.5 overflow-y-auto">
            {state.unmatched.map((u) => (
              <li key={u.key} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="min-w-40 flex-1">
                  <span className="font-medium">{u.label}</span>{" "}
                  <span className="text-xs text-slate-600">
                    · {plural(u.rows, "row")}
                    {u.reason === "several" ? " · more than one employee has this name" : ""}
                  </span>
                </span>
                <select name={`pick_${u.key}`} defaultValue="" className="input w-auto py-1">
                  <option value="">Not matched yet</option>
                  <option value="0">Leave out their shifts</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      {state && !state.error && state.columns.length > 0 && !fresh && <Summary state={state} />}

      <div className="flex flex-wrap gap-2">
        {state?.done ? (
          <Link href={forOne ? `/staff/${forOne.id}` : "/staff"} className="btn-primary">
            Done
          </Link>
        ) : (
          <>
            <button className={checked && !fresh ? "btn-secondary" : "btn-primary"} disabled={pending}>
              {pending ? "Checking…" : checked && !fresh ? "Check Again" : "Check File"}
            </button>
            {checked && !fresh && state.ready > 0 && (
              <button type="button" className="btn-primary" disabled={pending} onClick={() => send(true)}>
                Import {plural(state.ready, "Shift")}
              </button>
            )}
          </>
        )}
      </div>
    </form>
  );
}

function Summary({ state }: { state: NonNullable<HistoryImportResult> }) {
  const notes = [
    state.duplicates && `${plural(state.duplicates, "shift")} already imported (or in the file twice)`,
    state.inCallTime && `${plural(state.inCallTime, "shift")} already on the CallTime schedule`,
    state.otherPeople && `${plural(state.otherPeople, "row")} for other employees`,
    state.skipped && `${plural(state.skipped, "row")} you chose to leave out`,
    state.unmatched.length &&
      `${plural(
        state.unmatched.reduce((n, u) => n + u.rows, 0),
        "row",
      )} for names not matched yet`,
  ].filter(Boolean);
  return (
    <div className="space-y-3">
      <p className={`rounded-lg p-3 text-sm ${state.done ? "bg-emerald-50 text-emerald-900" : "bg-slate-50 text-slate-800"}`}>
        {state.done ? "Imported" : "Ready to import"} <strong>{plural(state.ready, "shift")}</strong> ({state.hours.toLocaleString("en-US")} hours)
        for {plural(state.people, "person", "people")}.{notes.length > 0 && <> Left out: {notes.join("; ")}.</>}
      </p>
      {state.problems.length > 0 && (
        <details className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900" open>
          <summary className="cursor-pointer font-medium">Rows that can&apos;t be imported ({state.problems.length})</summary>
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
            {state.problems.slice(0, 200).map((n, i) => (
              <li key={i}>
                <span className="font-medium">
                  Row {n.line}, {n.name}:
                </span>{" "}
                {n.message}
              </li>
            ))}
          </ul>
        </details>
      )}
      {!state.done && state.sample.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1 pr-3 font-medium">Row</th>
                <th className="py-1 pr-3 font-medium">Employee</th>
                <th className="py-1 pr-3 font-medium">When</th>
                <th className="py-1 pr-3 font-medium">Hours</th>
                <th className="py-1 pr-3 font-medium">Position</th>
                <th className="py-1 font-medium">Shift</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.sample.map((r) => (
                <tr key={r.line}>
                  <td className="py-1 pr-3 time">{r.line}</td>
                  <td className="py-1 pr-3">{r.name}</td>
                  <td className="py-1 pr-3 time">{r.when}</td>
                  <td className="py-1 pr-3 time">{r.hours}</td>
                  <td className="py-1 pr-3">{r.position}</td>
                  <td className="py-1">{r.title}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-xs text-slate-500">The first few rows, so you can check the columns are right.</p>
        </div>
      )}
    </div>
  );
}
