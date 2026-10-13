"use client";

const pad = (n: number) => String(n).padStart(2, "0");

/** Hour, minute, AM/PM pickers for one time of day, as 24-hour "HH:MM". */
export function TimePicker({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [h24, m] = value.split(":").map(Number);
  const ampm = h24 < 12 ? "AM" : "PM";
  const h12 = h24 % 12 || 12;
  const set = (h: number, min: number, ap: string) => onChange(`${pad((h % 12) + (ap === "PM" ? 12 : 0))}:${pad(min)}`);
  const cls = "input w-auto pr-8";
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <select className={cls} value={h12} onChange={(e) => set(Number(e.target.value), m, ampm)} aria-label={`${label} hour`}>
        {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
          <option key={h} value={h}>
            {pad(h)}
          </option>
        ))}
      </select>
      <span>:</span>
      <select className={cls} value={m} onChange={(e) => set(h12, Number(e.target.value), ampm)} aria-label={`${label} minute`}>
        {Array.from({ length: 12 }, (_, i) => i * 5)
          .concat(m % 5 ? [m] : [])
          .sort((a, b) => a - b)
          .map((min) => (
            <option key={min} value={min}>
              {pad(min)}
            </option>
          ))}
      </select>
      <select className={cls} value={ampm} onChange={(e) => set(h12, m, e.target.value)} aria-label={`${label} AM or PM`}>
        <option>AM</option>
        <option>PM</option>
      </select>
    </div>
  );
}
