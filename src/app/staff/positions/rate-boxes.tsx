import { rateInput } from "@/lib/money";
import { RATE_KIND_LABEL, RATE_KINDS, type RateKind, type RateSet } from "@/lib/pay";

const FIELD: Record<RateKind, string> = { hourly: "rate", linear: "linear", football: "football" };

/** The Per hour, Linear and Football rate boxes for a position, side by side. */
export function RateBoxes({ label, rates, dense = false }: { label: string; rates?: RateSet; dense?: boolean }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {RATE_KINDS.map((k) => (
        <label key={k} className="block min-w-0 text-sm">
          <span className="label">{RATE_KIND_LABEL[k]}</span>
          <input
            name={FIELD[k]}
            inputMode="decimal"
            defaultValue={rateInput(rates?.[k])}
            placeholder="$0.00"
            className={`input ${dense ? "py-1" : ""}`}
            aria-label={`${label} ${RATE_KIND_LABEL[k].toLowerCase()} rate`}
          />
        </label>
      ))}
    </div>
  );
}
