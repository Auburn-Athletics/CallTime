"use client";

import { useState } from "react";
import { repeatedOffsets } from "@/lib/time";

/**
 * A clock-in or clock-out box on a Fix form (security review, 2026-11-18). On the night clocks fall back, 1:00 to
 * 2:00 AM happens twice; a time in that hour shows a box for "the second time", checked if that's how it was
 * punched. The form then says the box was shown (`<name>SecondPassShown`), so updatePunch uses what it says.
 */
export function PunchTimeField({
  name,
  label,
  defaultValue,
  offset,
  required,
}: {
  name: "clockIn" | "clockOut";
  label: string;
  /** The time as a datetime-local value ("YYYY-MM-DDTHH:MM"), or "" for none. */
  defaultValue: string;
  /** The offset recorded for the punch (minutes east of UTC), if any. */
  offset: number | null;
  required?: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  const repeated = value ? repeatedOffsets(`${value.replace("T", " ")}:00`) : null;
  const wasSecond = !!repeated && value === defaultValue && offset === repeated.second;
  return (
    <>
      <label className="block text-xs">
        <span className="label">{label}</span>
        <input type="datetime-local" name={name} value={value} onChange={(e) => setValue(e.target.value)} className="input" required={required} />
      </label>
      {repeated && (
        <label className="flex items-start gap-2 text-xs text-amber-800">
          <input type="hidden" name={`${name}SecondPassShown`} value="1" />
          <input key={value} type="checkbox" name={`${name}SecondPass`} defaultChecked={wasSecond} className="mt-0.5 h-4 w-4 accent-brand" />
          Clocks fell back this night, so this time happened twice. Check if it was the second time, after the change.
        </label>
      )}
    </>
  );
}
