"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { markAttendance } from "@/app/actions";
import { useActionDone } from "@/components/toaster";
import { ATTENDANCE_TEXT } from "@/lib/attendance-text";

/** What a button says while its action runs, so the press visibly did something (Dec 13 list, Jake). */
const WORKING = { no_show: "Marking…", excused: "Marking…", clear: "Undoing…" } as const;

function Mark({ kind, className, title }: { kind: "no_show" | "excused" | "clear"; className: string; title?: string }) {
  const { pending, data } = useFormStatus();
  const mine = pending && data?.get("kind") === kind;
  return (
    <button name="kind" value={kind} className={className} title={title} disabled={pending} aria-busy={mine}>
      {mine ? WORKING[kind] : kind === "clear" ? "Undo" : ATTENDANCE_TEXT[kind]}
    </button>
  );
}

/**
 * Buttons to mark the person on a started shift a no-show or excused, or to undo the mark (Jake, 2026-11-13).
 * On the Time Clock's "Should be clocked in" list and the Game Day Board. `dark` is for the board's dark panels.
 * A press disables the buttons while it saves, then says what happened in a message at the bottom of the screen.
 */
export function AttendanceActions({
  shiftId,
  attendance,
  dark = false,
}: {
  shiftId: number;
  attendance: "no_show" | "excused" | null;
  dark?: boolean;
}) {
  const [state, run] = useActionState(
    async (_prev: { ok?: string; error?: string } | null, form: FormData) => (await markAttendance(form)) ?? null,
    null,
  );
  useActionDone(state, { toastErrors: true });
  const small = dark ? "min-h-9 rounded-md border border-white/25 px-2.5 text-xs font-semibold text-white hover:bg-white/10" : "btn-secondary btn-sm";
  return (
    <form action={run} className="flex items-center gap-2">
      <input type="hidden" name="shiftId" value={shiftId} />
      {attendance ? (
        <>
          {/* The board shows the mark in its own status column. */}
          {!dark && (
            <span className={`text-xs font-semibold ${attendance === "no_show" ? "text-red-700" : "text-slate-600"}`}>
              {ATTENDANCE_TEXT[attendance]}
            </span>
          )}
          <Mark kind="clear" className={small} />
        </>
      ) : (
        <>
          <Mark kind="no_show" className={small} title="Didn't come and didn't say so" />
          <Mark kind="excused" className={small} title="Missed it with a good reason" />
        </>
      )}
    </form>
  );
}
