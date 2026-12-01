"use client";

import { DeleteClockIn, FixButton } from "../fix-punch";
import { useState, useTransition } from "react";
import { approvePunches, undoApprovePunches, unapprovePunch, updatePunch } from "@/app/actions";
import { PunchTimeField } from "../punch-time-field";
import { PunchForm } from "../punch-form";
import type { Punch } from "@/lib/data";
import { dateLocale, formatTime } from "@/lib/time";
import { workedHours } from "@/lib/clock";
import { CheckIcon } from "@/components/ui";
import { toast } from "@/components/toaster";

const toDate = (local: string) => new Date(`${local.replace(" ", "T")}Z`);
const clock = (local: string) => formatTime(local);
const dayLabel = (day: string) =>
  toDate(`${day} 00:00:00`).toLocaleDateString(dateLocale(), { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
/** Time worked on a finished clock-in, breaks taken out: "4h 5m". */
const worked = (p: Punch) => {
  const mins = Math.round(workedHours(p, p.clockOut!) * 60);
  const h = Math.floor(mins / 60);
  return h ? `${h}h ${mins % 60}m` : `${mins}m`;
};

/**
 * Finished clock-ins grouped by day, with the scheduled times under the actual
 * ones, and Approve buttons (one row, or every checked row) for payroll.
 */
export function TimeSheet({ punches }: { punches: Punch[] }) {
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [pending, startTransition] = useTransition();
  // What the last Approve said: how many were approved, and any left out (your own, or a closed pay period).
  const [said, setSaid] = useState<{ error?: string; ok?: string } | null>(null);
  const approvable = punches.filter((p) => !p.approvedAt).map((p) => p.id);
  const allChecked = approvable.length > 0 && approvable.every((id) => checked.has(id));

  const approve = (ids: number[]) =>
    startTransition(async () => {
      const form = new FormData();
      ids.forEach((id) => form.append("punchIds", String(id)));
      const r = await approvePunches(form);
      setSaid(r);
      if (r?.ok) {
        const approved = r.approvedIds ?? [];
        // Undo (Dec 1 list, Jake): for fifteen seconds the toast offers to take the whole batch back.
        toast(
          r.ok,
          "ok",
          approved.length > 1 || (approved.length === 1 && ids.length > 1)
            ? {
                run: async () => {
                  const f = new FormData();
                  approved.forEach((id) => f.append("punchIds", String(id)));
                  const u = await undoApprovePunches(f);
                  setSaid(u);
                  toast(u?.ok ?? u?.error ?? "Undone", u?.error ? "error" : "ok");
                },
              }
            : undefined,
        );
      }
      setChecked((c) => new Set([...c].filter((id) => !ids.includes(id))));
    });
  const toggle = (id: number) =>
    setChecked((c) => {
      const next = new Set(c);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const days = [...new Set(punches.map((p) => p.clockIn.slice(0, 10)))];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand"
            checked={allChecked}
            disabled={!approvable.length}
            onChange={() => setChecked(allChecked ? new Set() : new Set(approvable))}
            aria-label="Select all unapproved"
          />
          Select all
        </label>
        <button type="button" className="btn-primary" disabled={!checked.size || pending} onClick={() => approve([...checked])}>
          {pending ? "Approving…" : `Approve selected${checked.size ? ` (${checked.size})` : ""}`}
        </button>
        {said && (
          // On its own full-width row, left-aligned: it used to sit beside the buttons and read as shifted right (Dec 1 list, Jake).
          <p
            role={said.error ? "alert" : "status"}
            className={`w-full basis-full rounded-lg px-3 py-2 text-left text-sm ${said.error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}
          >
            {said.error ?? said.ok}
          </p>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="w-10 px-4 py-2">
                <span className="sr-only">Actions</span>
              </th>
              <th className="px-2 py-2 font-medium">Employee</th>
              <th className="px-2 py-2 font-medium">Clock in</th>
              <th className="px-2 py-2 font-medium">Clock out</th>
              <th className="px-2 py-2 font-medium">Length</th>
              <th className="px-2 py-2 font-medium">Show type</th>
              <th className="px-2 py-2 font-medium">Position</th>
              <th className="px-2 py-2 font-medium">Notes</th>
              <th className="px-4 py-2 text-right font-medium">Approval</th>
            </tr>
          </thead>
          {days.map((day) => (
            <tbody key={day} className="divide-y divide-slate-100 border-b border-slate-200">
              <tr className="bg-slate-50/60">
                <th colSpan={9} className="px-4 py-1.5 text-left text-xs font-semibold text-slate-600">
                  {dayLabel(day)}
                </th>
              </tr>
              {punches
                .filter((p) => p.clockIn.startsWith(day))
                .map((p) => (
                  <tr key={p.id} className={`align-top ${checked.has(p.id) ? "bg-brand-light/40" : ""}`}>
                    <td className="px-4 py-2">
                      {!p.approvedAt && (
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-brand"
                          checked={checked.has(p.id)}
                          onChange={() => toggle(p.id)}
                          aria-label={`Select ${p.firstName} ${p.lastName}`}
                        />
                      )}
                    </td>
                    <td className="px-2 py-2 font-medium whitespace-nowrap">
                      {p.lastName}, {p.firstName}
                      {p.source === "scheduler" && <span className="block text-xs font-normal text-slate-500">added by admin</span>}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap time">
                      {clock(p.clockIn)}
                      {p.shiftStart && <span className="block text-xs text-slate-500">{clock(p.shiftStart)} sched.</span>}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap time">
                      {p.clockOut && clock(p.clockOut)}
                      {p.clockOut && p.clockOut.slice(0, 10) !== day && (
                        <span className="block text-xs text-slate-500">{dayLabel(p.clockOut.slice(0, 10))}</span>
                      )}
                      {p.shiftEnd && <span className="block text-xs text-slate-500">{clock(p.shiftEnd)} sched.</span>}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap time">
                      {p.clockOut && worked(p)}
                      {p.breakSeconds >= 60 && <span className="block text-xs text-slate-500">{Math.round(p.breakSeconds / 60)} min break</span>}
                    </td>
                    <td className="px-2 py-2">{p.showTypeName ?? "—"}</td>
                    <td className="px-2 py-2">
                      {p.positionName ?? "—"}
                      {p.title && <span className="block text-xs text-slate-500">{p.title}</span>}
                    </td>
                    <td className="max-w-56 px-2 py-2 text-xs whitespace-pre-line text-slate-600">{p.notes}</td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-3">
                        <FixPunch punch={p} />
                        {p.approvedAt ? (
                          <PunchForm action={unapprovePunch} className="inline-flex flex-wrap items-center justify-end gap-2">
                            <input type="hidden" name="punchId" value={p.id} />
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200 ring-inset">
                              <CheckIcon className="h-3.5 w-3.5" /> Approved
                            </span>
                            <button className="text-xs text-slate-500 hover:underline">Undo</button>
                          </PunchForm>
                        ) : (
                          <button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => approve([p.id])}>
                            Approve
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

function FixPunch({ punch: p }: { punch: Punch }) {
  const input = (local: string) => local.slice(0, 16).replace(" ", "T");
  return (
    <FixButton label={"this clock-in"}>
      <PunchForm action={updatePunch} className="space-y-2">
        <input type="hidden" name="punchId" value={p.id} />
        <PunchTimeField name="clockIn" label="Clock in" defaultValue={input(p.clockIn)} offset={p.clockInOffset ?? null} required />
        <PunchTimeField name="clockOut" label="Clock out" defaultValue={p.clockOut ? input(p.clockOut) : ""} offset={p.clockOutOffset ?? null} />
        <label className="block text-xs">
          <span className="label">Notes</span>
          <textarea name="notes" defaultValue={p.notes ?? ""} rows={2} className="input" />
        </label>
        {p.approvedAt && <p className="text-xs text-amber-700">Changing the times takes away the approval.</p>}
        <button className="btn-primary w-full">Save</button>
      </PunchForm>
      <DeleteClockIn punchId={p.id} />
    </FixButton>
  );
}
