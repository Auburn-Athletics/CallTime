"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { importStaff, type ImportNote } from "./import/actions";
import { XIcon } from "@/components/ui";

/** The most a file can be once empty rows are dropped (imports take up to 2 MB). */
const UPLOAD_LIMIT = 2 * 1024 * 1024; // the server takes imports up to 2 MB (src/lib/staff-import.ts)

/** The Import button on Staff › Employees and its pop-up: pick a CSV or Excel file, check it, then import. */
export function ImportStaff() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState(0);
  return (
    <>
      <button
        type="button"
        className="btn-secondary"
        onClick={() => {
          setRound((r) => r + 1);
          setTimeout(() => dialog.current?.showModal());
        }}
      >
        Import
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Import staff"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(40rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
      >
        <ImportForm key={round} close={() => dialog.current?.close()} />
      </dialog>
    </>
  );
}

function Notes({ title, notes, tone }: { title: string; notes: ImportNote[]; tone: "red" | "amber" }) {
  if (!notes.length) return null;
  const color = tone === "red" ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900";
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

function ImportForm({ close }: { close: () => void }) {
  const [state, action, pending] = useActionState(importStaff, null);
  const [confirming, setConfirming] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [tooBig, setTooBig] = useState(false);
  // Sent by hand so the chosen file stays picked between Check and Import.
  const send = async (confirm: boolean) => {
    if (!form.current) return;
    const data = new FormData(form.current);
    const file = data.get("file");
    // Excel often saves a CSV with a million empty rows after the real ones (Jake's was 6 MB for 119 people),
    // which is over what the site accepts in one upload. Drop the empty lines before sending.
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
    setConfirming(confirm);
    startTransition(() => action(data));
  };
  const checked = state && !state.error && !state.done;
  const ready = checked ? state.adding + state.updating : 0;

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        send(false);
      }}
      className="flex max-h-[90vh] flex-col"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-4 sm:px-6 py-4">
        <h2 className="text-lg font-semibold">Import staff</h2>
        <button type="button" onClick={close} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
          <XIcon />
        </button>
      </div>

      <div className="space-y-4 overflow-y-auto p-4 sm:p-6">
        <div className="text-sm text-slate-600">
          <p>
            Upload an Excel (.xlsx) or CSV (.csv) file with one person per row. The first row names the columns. First name, Last name, Email, Status
            (Student, TES or Full-time) and Positions are needed, plus Expected graduation for students. New people missing positions or a graduation
            come in waiting for approval. Phone, Banner ID, Birthday, Join date, Show Types and Notes are optional. Separate several positions or show
            types with a semicolon.
          </p>
          <p className="mt-2">
            People already here (matched by email) get the columns you fill in updated. Positions and show types are added to the ones they have.
          </p>
          <p className="mt-2">
            Start from a template:{" "}
            <a download href="/staff/import/template?format=xlsx" className="font-medium text-brand hover:underline">
              Excel
            </a>{" "}
            ·{" "}
            <a download href="/staff/import/template?format=csv" className="font-medium text-brand hover:underline">
              CSV
            </a>
          </p>
        </div>

        <label className="block text-sm">
          <span className="label">File</span>
          <input
            type="file"
            name="file"
            required
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:font-medium file:text-slate-700 hover:file:bg-slate-200"
            onChange={() => setConfirming(false)}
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
            {state.done ? (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
                Imported {state.file}: {state.adding} added and {state.updating} updated.
                {state.problems.length > 0 && ` ${state.problems.length} ${state.problems.length === 1 ? "row was" : "rows were"} skipped.`}
              </p>
            ) : (
              <p className="text-sm" role="status">
                <span className="font-semibold">{state.file}</span> is ready: {state.adding} new {state.adding === 1 ? "person" : "people"} and{" "}
                {state.updating} {state.updating === 1 ? "update" : "updates"}.
                {state.problems.length > 0 &&
                  ` ${state.problems.length} ${state.problems.length === 1 ? "row has" : "rows have"} problems and will be skipped.`}
                {!!state.pending &&
                  ` ${state.pending} of the new people ${state.pending === 1 ? "has" : "have"} no positions or expected graduation yet, so they come in waiting for approval. Finish their profiles, then approve them.`}
              </p>
            )}
            <Notes title={state.done ? "Skipped" : "Will be skipped"} notes={state.problems} tone="red" />
            <Notes title="Notes" notes={state.warnings} tone="amber" />
            {!state.done && state.sample.length > 0 && (
              <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Name</th>
                      <th className="px-3 py-2 font-medium">Email</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.sample.map((r) => (
                      <tr key={r.line}>
                        <td className="px-3 py-2 whitespace-nowrap">{r.name}</td>
                        <td className="px-3 py-2">{r.email}</td>
                        <td className="px-3 py-2">{r.type}</td>
                        <td
                          className={`px-3 py-2 font-medium whitespace-nowrap ${r.action === "Add" ? "text-emerald-700" : r.action === "Update" ? "text-sky-700" : "text-amber-700"}`}
                        >
                          {r.action}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {ready > state.sample.length && <p className="px-3 py-1 text-xs text-slate-500">and {ready - state.sample.length} more</p>}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
        <button type="button" className="btn-secondary" onClick={close}>
          {state?.done ? "Close" : "Cancel"}
        </button>
        {!state?.done &&
          (checked && ready > 0 ? (
            <button type="button" className="btn-primary" disabled={pending} onClick={() => send(true)}>
              {pending && confirming ? "Importing…" : `Import ${ready} ${ready === 1 ? "person" : "people"}`}
            </button>
          ) : (
            <button className="btn-primary" disabled={pending}>
              {pending ? "Checking…" : "Check file"}
            </button>
          ))}
      </div>
    </form>
  );
}
