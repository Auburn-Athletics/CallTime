import { saveFeature } from "./actions";
import type { Features } from "@/lib/features";

/** An On/Off switch that saves as soon as it's tapped. `fields` go with it (the new value is "on": "1" or "0"). */
export function Toggle({
  on,
  label,
  action,
  fields = {},
}: {
  on: boolean;
  label: string;
  action: (form: FormData) => Promise<void>;
  fields?: Record<string, string>;
}) {
  return (
    <form action={action} className="flex shrink-0 items-center gap-3">
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <input type="hidden" name="on" value={on ? "0" : "1"} />
      <span className={`text-sm font-medium ${on ? "text-emerald-700" : "text-slate-500"}`}>{on ? "On" : "Off"}</span>
      <button
        role="switch"
        aria-checked={on}
        aria-label={label}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-brand" : "bg-slate-300"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-5.5" : "left-0.5"}`} />
      </button>
    </form>
  );
}

/** A section heading and description with a feature's On/Off switch beside them. */
export function FeatureHeader({ feature, on, title, children }: { feature: keyof Features; on: boolean; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-slate-500">{children}</p>
      </div>
      <Toggle on={on} label={title} action={saveFeature} fields={{ feature }} />
    </div>
  );
}
