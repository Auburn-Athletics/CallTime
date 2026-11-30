import { breakSecondsOf, workedHours } from "@/lib/clock";
import Link from "next/link";
import { deletePunch, updatePunch } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { PunchTimeField } from "./punch-time-field";
import { PunchForm } from "./punch-form";
import type { Punch } from "@/lib/data";
import { formatDay, formatTime, hoursBetween, toInputValue } from "@/lib/time";
import { rules } from "@/lib/rules";

/** Hours as h:mm, the same way the Dashboard's timer reads (Nov 27 list, Jake: it said 1:15:59 here 1.27h). */
export const hours = (n: number) => {
  const minutes = Math.round(n * 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
};

/** Minutes late against the shift's start, when more than the grace period (Admin settings › Scheduling › Late Clock-Ins). */
export function lateBy(p: Punch) {
  if (!p.shiftStart || p.clockIn <= p.shiftStart) return 0;
  const m = Math.round(hoursBetween(p.shiftStart, p.clockIn) * 60);
  return m > rules().lateAfter ? m : 0;
}

/** What the punch was for: the game and position, or the show type and position added by hand. */
export function punchLabel(p: Punch) {
  if (p.title) return `${p.title} · ${p.positionName ?? ""}`;
  if (p.positionName) return p.showTypeName ? `${p.showTypeName} · ${p.positionName}` : p.positionName;
  return "No shift";
}

/**
 * Clock-ins as a table, each with a Fix pop-over for correcting times and
 * notes or deleting it. `day` hides the date on punches from that day.
 */
export function PunchTable({ punches, day, now, showDate }: { punches: Punch[]; day?: string; now: string; showDate?: boolean }) {
  const total = punches.reduce((sum, p) => sum + workedHours(p, now), 0);
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500">
          <tr>
            <th className="px-4 py-2 font-medium">Name</th>
            <th className="px-4 py-2 font-medium">Worked</th>
            <th className="px-4 py-2 font-medium">In</th>
            <th className="px-4 py-2 font-medium">Out</th>
            <th className="px-4 py-2 text-right font-medium">Hours</th>
            <th className="px-4 py-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {punches.map((p) => (
            <tr key={p.id} className="align-top">
              <td className="px-4 py-2 font-medium whitespace-nowrap">
                {p.lastName}, {p.firstName}
                {p.source === "scheduler" && <span className="block text-xs font-normal text-slate-500">added by admin</span>}
              </td>
              <td className="px-4 py-2 text-slate-600">
                {p.eventId ? (
                  <Link href={`/events/${p.eventId}`} className="hover:underline">
                    {punchLabel(p)}
                  </Link>
                ) : (
                  punchLabel(p)
                )}
                {p.shiftStart && p.shiftEnd && (
                  <span className="block text-xs text-slate-500">
                    Scheduled {formatTime(p.shiftStart)} – {formatTime(p.shiftEnd)}
                  </span>
                )}
                {p.notes && <span className="block text-xs whitespace-pre-line text-slate-500 italic">{p.notes}</span>}
              </td>
              <td className="px-4 py-2 whitespace-nowrap time">
                {(showDate || (day && p.clockIn.slice(0, 10) !== day)) && (
                  <span className="block text-xs text-slate-500">{formatDay(p.clockIn)}</span>
                )}
                {formatTime(p.clockIn)}
                {lateBy(p) > 0 && <span className="ml-1 rounded bg-amber-50 px-1 text-xs font-medium text-amber-800">Late {lateBy(p)}m</span>}
              </td>
              <td className="px-4 py-2 whitespace-nowrap time">
                {p.clockOut ? (
                  <>
                    {(showDate || p.clockOut.slice(0, 10) !== p.clockIn.slice(0, 10)) && (
                      <span className="block text-xs text-slate-500">{formatDay(p.clockOut)}</span>
                    )}
                    {formatTime(p.clockOut)}
                  </>
                ) : (
                  <span className="font-medium text-emerald-700">On the Clock</span>
                )}
              </td>
              <td className="px-4 py-2 text-right time">
                {hours(workedHours(p, now))}
                {breakSecondsOf(p, p.clockOut ?? now) >= 60 && (
                  <span className="block text-xs text-slate-500">{Math.round(breakSecondsOf(p, p.clockOut ?? now) / 60)} min break</span>
                )}
              </td>
              <td className="px-4 py-2 text-right">
                <details className="relative inline-block text-left">
                  <summary className="cursor-pointer text-xs font-medium text-brand">Fix</summary>
                  <div className="absolute right-0 z-10 mt-1 w-64 space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                    <PunchForm action={updatePunch} className="space-y-2">
                      <input type="hidden" name="punchId" value={p.id} />
                      <PunchTimeField name="clockIn" label="Clock in" defaultValue={toInputValue(p.clockIn)} offset={p.clockInOffset ?? null} required />
                      <PunchTimeField name="clockOut" label="Clock out" defaultValue={p.clockOut ? toInputValue(p.clockOut) : ""} offset={p.clockOutOffset ?? null} />
                      <label className="block text-xs">
                        <span className="label">Notes</span>
                        <textarea name="notes" defaultValue={p.notes ?? ""} rows={2} className="input" />
                      </label>
                      <button className="btn-primary w-full">Save</button>
                    </PunchForm>
                    <PunchForm action={deletePunch}>
                      <input type="hidden" name="punchId" value={p.id} />
                      <ConfirmButton className="w-full text-xs font-medium text-red-700 hover:underline" message="Delete this clock-in?">
                        Delete clock-in
                      </ConfirmButton>
                    </PunchForm>
                  </div>
                </details>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-slate-200 text-sm font-medium">
          <tr>
            <td className="px-4 py-2" colSpan={4}>
              {punches.length} {punches.length === 1 ? "clock-in" : "clock-ins"}
            </td>
            <td className="px-4 py-2 text-right time">{hours(total)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
