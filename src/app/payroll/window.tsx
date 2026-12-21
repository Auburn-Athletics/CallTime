import Link from "next/link";
import { SegmentTabs } from "@/components/ui";
import { HelpTip } from "@/components/help-tip";
import { features } from "@/lib/features";
import { addDays, formatShortDay, today, weekStart } from "@/lib/time";

export type WindowSearch = { from?: string; to?: string };

const isDay = (v?: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * The payroll date window from the URL. Defaults to the last two full
 * Sunday–Saturday weeks plus this one so far, and the end date is included.
 */
export function payrollWindow(search: { from?: string | null; to?: string | null }) {
  const thisWeek = weekStart(today());
  let from = isDay(search.from) ? search.from : addDays(thisWeek, -7);
  let to = isDay(search.to) ? search.to : addDays(thisWeek, 6);
  if (to < from) [from, to] = [to, from];
  return { from, to, end: addDays(to, 1) };
}

export const windowLabel = (from: string, to: string) =>
  `${formatShortDay(`${from} 00:00:00`)}${from.slice(0, 4) !== to.slice(0, 4) ? `, ${from.slice(0, 4)}` : ""} – ${formatShortDay(`${to} 00:00:00`)}, ${to.slice(0, 4)}`;

function presets() {
  const t = today();
  const w = weekStart(t);
  const monthStart = `${t.slice(0, 7)}-01`;
  const lastMonthStart = `${addDays(monthStart, -1).slice(0, 7)}-01`;
  return [
    { label: "This week", from: w, to: addDays(w, 6) },
    { label: "Last week", from: addDays(w, -7), to: addDays(w, -1) },
    { label: "Last 2 weeks", from: addDays(w, -14), to: addDays(w, -1) },
    { label: "This month", from: monthStart, to: addDays(`${addDays(monthStart, 31).slice(0, 7)}-01`, -1) },
    { label: "Last month", from: lastMonthStart, to: addDays(monthStart, -1) },
  ];
}

// Pay Period first: it's what payday needs (walkthrough, 2026-11-13).
const TABS = [
  { href: "/payroll/pay-period", label: "Pay Period" },
  { href: "/payroll/time-sheets", label: "Confirmed Time Sheets" },
  { href: "/payroll/scheduled", label: "Scheduled Hours" },
  { href: "/payroll/time-card", label: "Time Card" },
  { href: "/payroll/show-type-rates", label: "Pay Rates" },
];

/** Payroll's title, its sections, and the date window the hours sections use. */
export function PayrollHeader({ path, from, to, actions }: { path: string; from?: string; to?: string; actions?: React.ReactNode }) {
  const qs = from && to ? `?from=${from}&to=${to}` : "";
  return (
    <>
      <h1 className="mb-4 font-display text-3xl leading-none font-bold tracking-wide uppercase sm:text-4xl">Payroll</h1>
      <SegmentTabs
        label="Payroll sections"
        className="mb-5"
        items={TABS.filter((t) => features().clockIn || t.href !== "/payroll/time-sheets").map((t) => ({
          href: `${t.href}${qs}`,
          label: t.label,
          on: path === t.href,
        }))}
      />

      {from && to && (
        <div className="card mb-6 p-4">
          <form key={`${from}-${to}`} action={path} className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap">
            <label className="min-w-0">
              <span className="label">From</span>
              <input type="date" name="from" defaultValue={from} className="input" required />
            </label>
            <label className="min-w-0">
              <span className="label">To</span>
              <input type="date" name="to" defaultValue={to} className="input" required />
            </label>
            <button className="btn-primary">Show</button>
            {actions && <div className="flex flex-wrap gap-2 *:w-full sm:ml-auto sm:*:w-auto">{actions}</div>}
          </form>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {presets().map((p) => {
              const on = p.from === from && p.to === to;
              return (
                <Link
                  key={p.label}
                  href={`${path}?from=${p.from}&to=${p.to}`}
                  aria-current={on ? "true" : undefined}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${on ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
                >
                  {p.label}
                </Link>
              );
            })}
            <span className="ml-1 text-xs text-slate-500">Showing {windowLabel(from, to)}</span>
          </div>
        </div>
      )}
    </>
  );
}

export function Tile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="card min-w-0 px-4 py-3">
      {/* The label wraps inside its tile ("Special events Adjusted Unit" ran out of it); the tip's own no-wrap is for table headers. */}
      <p className="text-xs font-medium text-slate-500 [&>span]:whitespace-normal">
        <HelpTip term={label}>{label}</HelpTip>
      </p>
      <p className="font-display text-3xl font-bold tabular-nums">
        {/* Money doesn't count up: a figure caught mid-count looked like a wrong total next to the table's (walkthrough, Dec 21). */}
        {value}
      </p>
    </div>
  );
}
