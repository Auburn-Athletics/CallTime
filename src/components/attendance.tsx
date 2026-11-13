import { markAttendance } from "@/app/actions";

export const ATTENDANCE_TEXT = { no_show: "No-show", excused: "Excused" } as const;

/**
 * Buttons to mark the person on a started shift a no-show or excused, or to undo the mark (Jake, 2026-11-13).
 * On the Time Clock's "Should be clocked in" list and the Game Day Board. `dark` is for the board's dark panels.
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
  const small = dark ? "min-h-9 rounded-md border border-white/25 px-2.5 text-xs font-semibold text-white hover:bg-white/10" : "btn-secondary btn-sm";
  if (attendance)
    return (
      <form action={markAttendance} className="flex items-center gap-2">
        <input type="hidden" name="shiftId" value={shiftId} />
        <input type="hidden" name="kind" value="clear" />
        {/* The board shows the mark in its own status column. */}
        {!dark && (
          <span className={`text-xs font-semibold ${attendance === "no_show" ? "text-red-700" : "text-slate-600"}`}>
            {ATTENDANCE_TEXT[attendance]}
          </span>
        )}
        <button className={small}>Undo</button>
      </form>
    );
  return (
    <div className="flex items-center gap-2">
      {(["no_show", "excused"] as const).map((kind) => (
        <form key={kind} action={markAttendance}>
          <input type="hidden" name="shiftId" value={shiftId} />
          <input type="hidden" name="kind" value={kind} />
          <button className={small} title={kind === "no_show" ? "Didn't come and didn't say so" : "Missed it with a good reason"}>
            {ATTENDANCE_TEXT[kind]}
          </button>
        </form>
      ))}
    </div>
  );
}
