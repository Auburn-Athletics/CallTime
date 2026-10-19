import { rateInput } from "@/lib/money";
import { plainKind, RATE_FIELD, rateKindLabel, RATE_KINDS, type RateSet } from "@/lib/pay";

/** The Digital, VB, Linear and Football rate boxes for a position. */
export function RateBoxes({ label, rates, dense = false }: { label: string; rates?: RateSet; dense?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {RATE_KINDS.map((k) => (
        <label key={k} className="block min-w-0 text-sm">
          <span className="label">{rateKindLabel(k)}</span>
          <input
            name={RATE_FIELD[k]}
            inputMode="decimal"
            defaultValue={rateInput(rates?.[k])}
            placeholder="$0.00"
            className={`input ${dense ? "py-1" : ""}`}
            aria-label={`${label} ${rateKindLabel(k).toLowerCase()} rate`}
          />
        </label>
      ))}
    </div>
  );
}

/** An hourly-only position's two boxes: the student and the TES hourly rate. */
export function HourlyOnlyBoxes({
  label,
  student,
  tes,
  dense = false,
}: {
  label: string;
  student?: number | null;
  tes?: number | null;
  dense?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(
        [
          ["rate", `${plainKind()} rate · Students`, student, "student"],
          ["tes", `${plainKind()} rate · TES`, tes, "TES"],
        ] as const
      ).map(([name, heading, cents, who]) => (
        <label key={name} className="block min-w-0 text-sm">
          <span className="label">{heading}</span>
          <input
            name={name}
            inputMode="decimal"
            defaultValue={rateInput(cents)}
            placeholder="$0.00"
            className={`input ${dense ? "py-1" : ""}`}
            aria-label={`${label} ${who} hourly rate`}
          />
        </label>
      ))}
    </div>
  );
}
