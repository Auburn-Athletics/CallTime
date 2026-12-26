"use client";

import { useActionState, useState, useTransition } from "react";
import { previewChecklists, saveChecklists, type ChecklistPreview, type SaveResult } from "./checklist-actions";
import type { ChecklistVariant } from "@/lib/checklist-types";

type Position = { id: number; name: string };

/**
 * Uploading checklists (Jake, 2026-12-08): pick PDF or Word files, check what was read, then approve. Nothing is saved
 * until Save Approved Checklists.
 */
export function ChecklistUpload({ positions, existing }: { positions: Position[]; existing: { positionId: number; variant: string }[] }) {
  const [state, action, reading] = useActionState(previewChecklists, null);
  return (
    <div>
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className="block min-w-0 flex-1">
          <span className="label">Checklist Files (PDF or Word)</span>
          <input
            type="file"
            name="files"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            multiple
            className="input"
          />
        </label>
        <button className="btn-primary" disabled={reading}>
          {reading ? "Reading…" : "Read Files"}
        </button>
      </form>
      {state?.error && (
        <p className="mt-3 text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      {state?.previews && (
        <Review key={state.previews.map((p) => p.id + p.fileName).join("|")} previews={state.previews} positions={positions} existing={existing} />
      )}
    </div>
  );
}

type Draft = { approve: boolean; positionId: number | null; variant: ChecklistVariant };

function Review({
  previews,
  positions,
  existing,
}: {
  previews: ChecklistPreview[];
  positions: Position[];
  existing: { positionId: number; variant: string }[];
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(previews.map((p) => [p.id, { approve: !p.error && p.positionId !== null, positionId: p.positionId, variant: p.variant }])),
  );
  const [result, setResult] = useState<SaveResult>(null);
  const [saving, startSaving] = useTransition();
  const set = (id: string, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  const chosen = previews.filter((p) => drafts[p.id].approve);
  const missing = chosen.filter((p) => drafts[p.id].positionId === null);
  const save = () => {
    startSaving(async () => {
      setResult(
        await saveChecklists(
          chosen.map((p) => ({
            fileName: p.fileName,
            title: p.title,
            positionId: drafts[p.id].positionId,
            variant: drafts[p.id].variant,
            sections: p.sections,
          })),
        ),
      );
    });
  };
  return (
    <div className="mt-6">
      <h3 className="font-semibold">Check What Was Read</h3>
      <p className="text-sm text-slate-500">
        Open each one to read it against your original. Choose its position and which shows it&apos;s for, then tick Approve. Nothing goes live until
        you save.
      </p>
      <ul className="mt-3 space-y-3">
        {previews.map((p) => {
          const d = drafts[p.id];
          const count = p.sections.reduce((n, s) => n + s.items.filter((i) => i.check).length, 0);
          const replaces = d.positionId !== null && existing.some((e) => e.positionId === d.positionId && e.variant === d.variant);
          return (
            <li key={p.id} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{p.title}</p>
                  <p className="text-xs text-slate-500">
                    {p.fileName}
                    {!p.error && ` · ${count} lines to tick`}
                  </p>
                </div>
                {!p.error && (
                  <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                    <input type="checkbox" className="h-5 w-5" checked={d.approve} onChange={(e) => set(p.id, { approve: e.target.checked })} />
                    Approve
                  </label>
                )}
              </div>
              {p.error ? (
                <p className="mt-2 text-sm text-red-700" role="alert">
                  {p.error}
                </p>
              ) : (
                <>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="label">Position</span>
                      <select
                        className="input"
                        value={d.positionId ?? ""}
                        onChange={(e) => set(p.id, { positionId: e.target.value ? Number(e.target.value) : null })}
                      >
                        <option value="">Choose a position…</option>
                        {positions.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="label">Show Types</span>
                      <select className="input" value={d.variant} onChange={(e) => set(p.id, { variant: e.target.value as ChecklistVariant })}>
                        <option value="any">Linear and digital</option>
                        <option value="linear">Linear only</option>
                        <option value="digital">Digital only</option>
                      </select>
                    </label>
                  </div>
                  {replaces && (
                    <p className="mt-2 text-sm text-amber-700">This replaces the checklist already saved for that position and show type.</p>
                  )}
                  {p.warnings.map((w) => (
                    <p key={w} className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      Check this: {w}
                    </p>
                  ))}
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm font-medium text-brand">Read it</summary>
                    <div className="mt-2 space-y-3 text-sm">
                      {p.sections.map((s, n) => (
                        <div key={n}>
                          {s.heading && (
                            <p className="font-semibold">
                              {s.heading}
                              {s.notes && " (a box for notes)"}
                            </p>
                          )}
                          <ul className="mt-1 space-y-0.5">
                            {s.items.map((i, k) => (
                              <li key={k} style={{ paddingLeft: `${i.level * 1.25}rem` }} className={i.check ? "" : "text-slate-500"}>
                                {i.check ? "☐ " : ""}
                                {i.text}
                                {i.hint && <span className="text-slate-500"> ({i.hint})</span>}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </details>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" disabled={saving || !chosen.length || missing.length > 0} onClick={save}>
          {saving ? "Saving…" : `Save Approved Checklists (${chosen.length})`}
        </button>
        {missing.length > 0 && <span className="text-sm text-amber-700">Choose a position for every approved file.</span>}
        {result?.ok && (
          <span className="text-sm text-emerald-700" role="status">
            {result.ok}
          </span>
        )}
        {result?.error && (
          <span className="text-sm text-red-700" role="alert">
            {result.error}
          </span>
        )}
      </div>
    </div>
  );
}
