"use client";

import { useActionState, useState } from "react";
import { saveSeasonTemplate } from "@/app/actions";
import type { SeasonTemplateRow } from "@/lib/data";

export type TypeChoice = { id: number; name: string; sports: string[] };

/** Add or edit one Season Template (Jake, 2026-11-20). */
export function SeasonTemplateForm({ template, types }: { template?: SeasonTemplateRow; types: TypeChoice[] }) {
  const [state, action, pending] = useActionState(saveSeasonTemplate, null);
  const [typeId, setTypeId] = useState(template?.showTypeId ?? types[0]?.id ?? 0);
  const [typeId2, setTypeId2] = useState(template?.showTypeId2 ?? 0);
  const [sport, setSport] = useState(template?.sport ?? "");
  const sports = [...new Set([...(types.find((t) => t.id === typeId)?.sports ?? []), ...(types.find((t) => t.id === typeId2)?.sports ?? [])])];
  const key = template?.id ?? "new";
  return (
    <form action={action} className="space-y-3">
      {template && <input type="hidden" name="id" value={template.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">
          <span className="label">Template Name</span>
          <input name="name" required maxLength={80} defaultValue={template?.name ?? ""} placeholder="Baseball Home Games" className="input" />
        </label>
        <label className="block text-sm">
          <span className="label">Show Type</span>
          <select name="showTypeId" value={typeId} onChange={(e) => setTypeId(Number(e.target.value))} className="input">
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="label">Second Show Type (optional)</span>
          <select name="showTypeId2" value={typeId2} onChange={(e) => setTypeId2(Number(e.target.value))} className="input">
            <option value={0}>None</option>
            {types
              .filter((t) => t.id !== typeId)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="label">Sport</span>
          <input
            name="sport"
            maxLength={40}
            value={sport}
            onChange={(e) => setSport(e.target.value)}
            list={`sports-${key}`}
            placeholder={sports.length ? `Pick one: ${sports.join(", ")}` : "Baseball"}
            required={sports.length > 0}
            className="input"
          />
          <datalist id={`sports-${key}`}>
            {sports.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label className="block text-sm">
          <span className="label">Game Name Starts With</span>
          <input
            name="gamePrefix"
            maxLength={60}
            defaultValue={template?.gamePrefix ?? ""}
            placeholder={sport ? `${sport} vs.` : "Baseball vs."}
            className="input"
          />
          <span className="mt-1 block text-xs text-slate-500">
            Goes before the opponent: &ldquo;{(template?.gamePrefix || (sport ? `${sport} vs.` : "Baseball vs.")).trim()} Florida&rdquo;.
          </span>
        </label>
        <label className="block text-sm">
          <span className="label">Crew Call (minutes before start)</span>
          <input name="callBefore" type="number" min={0} max={480} step={5} required defaultValue={template?.callBefore ?? 120} className="input" />
        </label>
        <label className="block text-sm">
          <span className="label">Game Length (hours from start to end)</span>
          <input
            name="lengthHours"
            type="number"
            min={0.25}
            max={12}
            step={0.25}
            required
            defaultValue={(template?.length ?? 180) / 60}
            className="input"
          />
        </label>
        <label className="block text-sm">
          <span className="label">Venue</span>
          <input name="venue" maxLength={120} defaultValue={template?.venue ?? ""} placeholder="Plainsman Park" className="input" />
        </label>
        <label className="block text-sm">
          <span className="label">Network (when the file has none)</span>
          <input name="outlet" maxLength={80} defaultValue={template?.outlet ?? ""} placeholder="SEC Network+" className="input" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="homeOnly" defaultChecked={template?.homeOnly ?? true} />
        Home games only (leave out away and neutral-site games)
      </label>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button className="btn-primary" disabled={pending || !types.length}>
          {pending ? "Saving…" : template ? "Save" : "Add Template"}
        </button>
        {state?.ok && (
          <span className="text-emerald-700" role="status">
            {state.ok}
          </span>
        )}
        {state?.error && (
          <span className="text-red-700" role="alert">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}
