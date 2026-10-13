import { rateInput } from "@/lib/money";
import { RATE_FIELD, RATE_KIND_LABEL, RATE_KINDS, type RateSet } from "@/lib/pay";

/** The Digital, VB, Linear and Football rate boxes for a position. */
export function RateBoxes({ label, rates, dense = false }: { label: string; rates?: RateSet; dense?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {RATE_KINDS.map((k) => (
        <label key={k} className="block min-w-0 text-sm">
          <span className="label">{RATE_KIND_LABEL[k]}</span>
          <input
            name={RATE_FIELD[k]}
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
