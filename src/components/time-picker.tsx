"use client";

/**
 * One time of day, as 24-hour "HH:MM". The device's own time picker (walkthrough, 2026-11-13): two taps on a
 * phone instead of hour, minute and AM/PM drop-downs.
 */
export function TimePicker({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <input
      type="time"
      step={300}
      required
      value={value}
      onChange={(e) => e.target.value && onChange(e.target.value.slice(0, 5))}
      aria-label={label}
      className="input w-auto"
    />
  );
}
