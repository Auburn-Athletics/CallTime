"use client";

import Link from "next/link";
import { startTransition, useActionState, useRef, useState } from "react";
import { importGames, type GameImportResult } from "./actions";

const UPLOAD_LIMIT = 2 * 1024 * 1024; // the server takes imports up to 2 MB (src/lib/staff-import.ts)
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Notes({ title, notes, tone }: { title: string; notes: NonNullable<GameImportResult>["problems"]; tone: "red" | "slate" }) {
  if (!notes.length) return null;
  const color = tone === "red" ? "border-red-200 bg-red-50 text-red-900" : "border-slate-200 bg-slate-50 text-slate-700";
  return (
    <details className={`rounded-xl border px-3 py-2 text-sm ${color}`} open={tone === "red"}>
      <summary className="cursor-pointer font-medium">
        {title} ({notes.length})
      </summary>
      <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
        {notes.map((n, i) => (
          <li key={i}>
            <span className="font-medium">
              Row {n.line}, {n.name}:
            </span>{" "}
            {n.message}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Pick a CSV or Excel file of shifts or games, check what it will add, then add them. */
export function ImportGames({ templates }: { templates: { id: number; name: string }[] }) {
  const [state, action, pending] = useActionState(importGames, null);
  const form = useRef<HTMLFormElement>(null);
  const [tooBig, setTooBig] = useState(false);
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
    if (confirm) data.set("confirm", "1");
    startTransition(() => action(data));
  };
  const checked = state && !state.error && !state.done;

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        send(false);
      }}
      className="card space-y-4 p-5"
    >
      {templates.length > 0 && (
        <label className="block text-sm">
          <span className="label">Season Template</span>
          <select name="templateId" defaultValue="" className="input">
            <option value="">None: the file has every column</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block text-sm">
        <span className="label">File</span>
        <input
          type="file"
          name="file"
          required
          accept=".xlsx,.csv,.ics,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/calendar"
          className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:font-medium file:text-slate-700 hover:file:bg-slate-200"
        />
      </label>

      {tooBig && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          That file is over 2 MB. Delete empty rows and extra columns, or split it into smaller files.
        </p>
      )}
      {!tooBig && state?.error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {state.error}
        </p>
      )}

      {!tooBig && state && !state.error && (
        <div className="space-y-3">
          {state.kind === "schedule" ? (
            <p className={`text-sm ${state.done ? "rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800" : ""}`} role="status">
              {state.done ? "Imported" : <span className="font-semibold">{state.file}</span>}
              {state.done ? " " : " is ready: "}
              {state.shifts
                ? `${plural(state.shifts, "shift")} (${state.people} with someone on them)`
                : "nothing new; everything in it is already on the schedule"}
              {state.adding > 0 && `, including ${plural(state.adding, "new game")}`}
              {(state.emptySpots ?? 0) > 0 && `, plus ${plural(state.emptySpots!, "empty spot")} for the show type positions the file leaves out`}
              {state.done ? `. They aren't published yet; Publish on the Schedule sends them out.` : "."}
              {!state.done &&
                state.problems.length > 0 &&
                ` ${state.problems.length} ${state.problems.length === 1 ? "row has" : "rows have"} problems and will be skipped.`}
            </p>
          ) : state.done ? (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
              Added {state.adding} {state.adding === 1 ? "game" : "games"} from {state.file}.{" "}
              <Link href="/coverage?days=28" className="font-medium underline">
                See What Still Needs Crew
              </Link>
            </p>
          ) : (
            <p className="text-sm" role="status">
              <span className="font-semibold">{state.file}</span> is ready: {state.adding} new {state.adding === 1 ? "game" : "games"}.
              {state.problems.length > 0 &&
                ` ${state.problems.length} ${state.problems.length === 1 ? "row has" : "rows have"} problems and will be skipped.`}
            </p>
          )}
          <Notes title={state.done ? "Skipped" : "Will be skipped"} notes={state.problems} tone="red" />
          <Notes title={state.kind === "schedule" ? "Already on the schedule, left out" : "Left out"} notes={state.skipped} tone="slate" />
          {checked && state.sample.length > 0 && (
            <div className="max-h-80 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Game</th>
                    <th className="px-3 py-2 font-medium">When</th>
                    <th className="px-3 py-2 font-medium">Show type</th>
                    <th className="px-3 py-2 text-right font-medium">{state.kind === "schedule" ? "Shifts" : "Spots"}</th>
                    {state.kind === "schedule" && <th className="px-3 py-2 text-right font-medium">Crew</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.sample.map((g) => (
                    <tr key={g.line}>
                      <td className="px-3 py-1.5">
                        {g.title}
                        {g.isNew && (
                          <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">New game</span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 whitespace-nowrap">{g.when}</td>
                      <td className="px-3 py-1.5">{g.showType}</td>
                      <td className="px-3 py-1.5 text-right time">{g.spots}</td>
                      {state.kind === "schedule" && <td className="px-3 py-1.5 text-right time">{g.people}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {state.adding > state.sample.length && (
                <p className="px-3 py-1.5 text-xs text-slate-500">and {state.adding - state.sample.length} more</p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button className="btn-secondary" disabled={pending}>
          {pending ? "Checking…" : "Check File"}
        </button>
        {checked && state.kind === "schedule" && (state.shifts ?? 0) > 0 && (
          <button type="button" className="btn-primary" disabled={pending} onClick={() => send(true)}>
            Import {plural(state.shifts!, "Shift")}
          </button>
        )}
        {checked && state.kind !== "schedule" && state.adding > 0 && (
          <button type="button" className="btn-primary" disabled={pending} onClick={() => send(true)}>
            Add {state.adding} {state.adding === 1 ? "game" : "games"}
          </button>
        )}
      </div>
    </form>
  );
}
