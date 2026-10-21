"use client";

import { useActionState, useState } from "react";
import { DATE_FORMATS, regionOf, REGIONS, TIME_FORMATS } from "@/lib/regions";
import { WEEKDAY_LONG, type TimePrefs } from "@/lib/time";
import { saveTimeLanguage } from "./actions";

/** Admin settings › Time and Language: country, time zone, date and time format. */
export function TimeLanguageForm({ prefs }: { prefs: TimePrefs }) {
  const [state, action, pending] = useActionState(saveTimeLanguage, null);
  const [country, setCountry] = useState(prefs.country);
  const [zone, setZone] = useState(prefs.timeZone);
  const [dateFormat, setDateFormat] = useState(prefs.dateFormat);
  const [timeFormat, setTimeFormat] = useState(prefs.timeFormat);
  const region = regionOf(country) ?? REGIONS[0];
  // A new country lists its time zones and suggests its usual formats.
  const pickCountry = (code: string) => {
    const r = regionOf(code)!;
    setCountry(code);
    if (!r.zones.some(([id]) => id === zone)) setZone(r.zones[0][0]);
    setDateFormat(r.dateFormat);
    setTimeFormat(r.timeFormat);
  };
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="label">Country</span>
          <select name="country" value={country} onChange={(e) => pickCountry(e.target.value)} className="input">
            {REGIONS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="label">Time zone</span>
          <select name="timeZone" value={zone} onChange={(e) => setZone(e.target.value)} className="input">
            {region.zones.map(([id, label]) => (
              <option key={id} value={id}>
                {label} ({id.split("/").pop()!.replace(/_/g, " ")})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="label">Date format</span>
          <select name="dateFormat" value={dateFormat} onChange={(e) => setDateFormat(e.target.value as TimePrefs["dateFormat"])} className="input">
            {DATE_FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="label">Time format</span>
          <select name="timeFormat" value={timeFormat} onChange={(e) => setTimeFormat(e.target.value as TimePrefs["timeFormat"])} className="input">
            {TIME_FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="label">Weeks start on</span>
          <select key={prefs.weekStartsOn ?? 0} name="weekStartsOn" defaultValue={prefs.weekStartsOn ?? 0} className="input">
            {WEEKDAY_LONG.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-slate-500">Used by the schedule&apos;s week and month views, weekly hour limits and reports.</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        {state?.ok && (
          <span className="text-sm text-emerald-700" role="status">
            {state.ok}
          </span>
        )}
        {state?.error && (
          <span className="text-sm text-red-700" role="alert">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}
