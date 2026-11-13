import "server-only";
import { minutesAfterStart, tardiesInTerm } from "@/lib/data/attendance";
import { notify, notifyAdmins } from "@/lib/notify";
import { rules } from "@/lib/rules";
import { dayKey, formatShortDay, formatTime } from "@/lib/time";
import { isTardy, warnsAt } from "@/lib/tardies";

/**
 * Right after someone clocks in for a shift: if it was a tardy and it brings them to 3 (or 6, 9…)
 * this semester, warns them and every administrator (Jake, 2026-11-13).
 */
export async function warnAfterClockIn(person: { id: number; firstName: string; lastName: string }, clockIn: string, shiftStart: string) {
  const { lateReportFrom: from, lateReportTo: to } = rules();
  if (!isTardy(minutesAfterStart(shiftStart, clockIn), { from, to })) return;
  const { term, tardies } = await tardiesInTerm(person.id, dayKey(clockIn));
  const count = tardies.length;
  if (!warnsAt(count)) return;
  const range = to === null ? `${from} or more minutes` : `${from} to ${to} minutes`;
  const list = tardies
    .map(
      (t) =>
        `${formatShortDay(t.clockIn)}: ${t.title ?? "Shift"}, call ${formatTime(t.shiftStart)}, clocked in ${formatTime(t.clockIn)} (${t.minutes} min late)`,
    )
    .join("\n");
  await notify(person.id, "tardy", {
    subject: `You've been late ${count} times this semester`,
    text: `You've clocked in ${range} after call time ${count} times in ${term.label}. Please plan to arrive on time.\n\n${list}`,
    path: "/",
  });
  await notifyAdmins(
    "tardy_admin",
    {
      subject: `${person.firstName} ${person.lastName} has ${count} tardies`,
      text: `${person.firstName} ${person.lastName} has clocked in ${range} late ${count} times in ${term.label}.\n\n${list}`,
      path: `/staff/${person.id}`,
    },
    person.id,
  );
}
